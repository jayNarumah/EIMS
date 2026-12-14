import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { promises as dns } from 'node:dns';
import { randomBytes } from 'node:crypto';
import type { CreateDomainRequest, DomainKind, DomainSummary } from '@plentywise/contracts';
import { PlatformAuditService } from '../auth/platform-audit.service';
import { CacheService } from '../redis/cache.service';
import {
  isPlatformManagedSubdomain,
  slugFromManagedSubdomain,
  tenantBaseDomain,
  tenantSubdomainHostname,
} from '../tenancy/tenant-base-domain';
import { ControlDataSourceService } from './control-data-source.service';

@Injectable()
export class DomainsService {
  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly audit: PlatformAuditService,
    private readonly cache: CacheService,
  ) {}

  async list(tenantId: string): Promise<DomainSummary[]> {
    await this.assertTenant(tenantId);
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT id, hostname, kind, is_primary, verified_at, verification_token, verification_method,
             last_checked_at, ssl_status, ssl_issued_at, ssl_expires_at, ssl_provider, ssl_error
      FROM tenant_domains
      WHERE tenant_id = $1
      ORDER BY kind ASC, is_primary DESC, hostname ASC
      `,
      [tenantId],
    );
    return rows.map((row: Record<string, unknown>) => this.toSummary(row));
  }

  async add(
    tenantId: string,
    actorId: string,
    input: CreateDomainRequest,
  ): Promise<DomainSummary> {
    const tenant = await this.assertTenant(tenantId);
    const hostname = input.hostname.trim().toLowerCase();
    if (!/^[a-z0-9.-]+$/.test(hostname) || hostname.includes('..') || hostname.startsWith('.') || hostname.endsWith('.')) {
      throw new BadRequestException('Invalid hostname');
    }

    if (isPlatformManagedSubdomain(hostname)) {
      const expected = tenantSubdomainHostname(tenant.slug);
      if (hostname !== expected) {
        throw new BadRequestException(
          `Platform subdomains are assigned as ${expected}. Add a custom domain outside ${tenantBaseDomain()} instead.`,
        );
      }
      throw new BadRequestException('Platform subdomain is already provisioned for this tenant');
    }

    const token = randomBytes(16).toString('hex');
    const ds = await this.controlDb.getDataSource();
    try {
      if (input.isPrimary) {
        await ds.query(`UPDATE tenant_domains SET is_primary = FALSE WHERE tenant_id = $1`, [
          tenantId,
        ]);
      }
      const rows = await ds.query(
        `
        INSERT INTO tenant_domains (
          tenant_id, hostname, is_primary, verified_at, kind, verification_token, verification_method
        )
        VALUES ($1, $2, $3, NULL, 'custom', $4, 'dns_txt')
        RETURNING id, hostname, kind, is_primary, verified_at, verification_token, verification_method, last_checked_at
        `,
        [tenantId, hostname, input.isPrimary ?? false, token],
      );
      const domain = this.toSummary(rows[0]);
      await this.audit.record({
        actorId,
        action: 'domains.create',
        resourceType: 'tenant_domain',
        resourceId: domain.id,
        payload: { tenantId, hostname, kind: 'custom' },
      });
      return domain;
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (text.includes('duplicate key') || text.includes('unique')) {
        throw new ConflictException(`Hostname already registered: ${hostname}`);
      }
      throw error;
    }
  }

  async verify(tenantId: string, actorId: string, domainId: string): Promise<DomainSummary> {
    await this.assertTenant(tenantId);
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT id, hostname, kind, is_primary, verified_at, verification_token, verification_method, last_checked_at
      FROM tenant_domains
      WHERE id = $1 AND tenant_id = $2
      `,
      [domainId, tenantId],
    );
    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      throw new NotFoundException('Domain not found');
    }
    if (String(row.kind) === 'subdomain') {
      return this.toSummary(row);
    }
    if (row.verified_at) {
      return this.toSummary(row);
    }
    const token = String(row.verification_token ?? '');
    const hostname = String(row.hostname);
    const ok = await this.checkDnsChallenge(hostname, token);
    await ds.query(`UPDATE tenant_domains SET last_checked_at = NOW() WHERE id = $1::uuid`, [
      domainId,
    ]);
    if (!ok) {
      throw new BadRequestException(
        `DNS TXT verification failed for _plentywise.${hostname}. Expected value plentywise-verify=${token}`,
      );
    }
    await ds.query(
      `
      UPDATE tenant_domains
      SET verified_at = NOW(), last_checked_at = NOW()
      WHERE id = $1::uuid
      `,
      [domainId],
    );
    const refreshed = await ds.query(
      `
      SELECT id, hostname, kind, is_primary, verified_at, verification_token, verification_method, last_checked_at
      FROM tenant_domains
      WHERE id = $1::uuid
      `,
      [domainId],
    );
    const domain = this.toSummary(refreshed[0]);
    await this.audit.record({
      actorId,
      action: 'domains.verify',
      resourceType: 'tenant_domain',
      resourceId: domain.id,
      payload: { tenantId, hostname },
    });
    await this.cache.invalidateTenant(tenantId);
    return domain;
  }

  async setPrimary(tenantId: string, actorId: string, domainId: string): Promise<DomainSummary> {
    await this.assertTenant(tenantId);
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT id, hostname, kind, is_primary, verified_at, verification_token, verification_method, last_checked_at
      FROM tenant_domains
      WHERE id = $1 AND tenant_id = $2
      `,
      [domainId, tenantId],
    );
    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      throw new NotFoundException('Domain not found');
    }
    if (!row.verified_at) {
      throw new BadRequestException('Only verified domains can be set as primary');
    }

    await ds.query(`UPDATE tenant_domains SET is_primary = FALSE WHERE tenant_id = $1`, [tenantId]);
    await ds.query(`UPDATE tenant_domains SET is_primary = TRUE WHERE id = $1::uuid`, [domainId]);

    const refreshed = await ds.query(
      `
      SELECT id, hostname, kind, is_primary, verified_at, verification_token, verification_method, last_checked_at
      FROM tenant_domains
      WHERE id = $1::uuid
      `,
      [domainId],
    );
    const domain = this.toSummary(refreshed[0]);
    await this.audit.record({
      actorId,
      action: 'domains.set_primary',
      resourceType: 'tenant_domain',
      resourceId: domain.id,
      payload: { tenantId, hostname: domain.hostname, kind: domain.kind },
    });
    await this.cache.invalidateTenant(tenantId);
    return domain;
  }

  private async checkDnsChallenge(hostname: string, token: string): Promise<boolean> {
    const expected = `plentywise-verify=${token}`;
    const recordName = `_plentywise.${hostname}`;

    const allowLocal =
      (process.env.DOMAIN_VERIFY_ALLOW_LOCAL ?? 'true').toLowerCase() !== 'false';
    if (
      allowLocal &&
      (hostname.endsWith('.local') || hostname.endsWith('.localhost') || hostname === 'localhost')
    ) {
      return token.length >= 16;
    }

    try {
      const records = await dns.resolveTxt(recordName);
      const flat = records.map((parts) => parts.join(''));
      return flat.some((value) => value.includes(expected));
    } catch {
      return false;
    }
  }

  private async assertTenant(tenantId: string): Promise<{ id: string; slug: string }> {
    const ds = await this.controlDb.getDataSource();
    const rows: Array<{ id: string; slug: string }> = await ds.query(
      `SELECT id::text AS id, slug FROM tenants WHERE id = $1`,
      [tenantId],
    );
    if (!rows[0]) {
      throw new NotFoundException('Tenant not found');
    }
    return rows[0];
  }

  private toSummary(row: Record<string, unknown>): DomainSummary {
    const hostname = String(row.hostname);
    const kind = (String(row.kind ?? 'custom') as DomainKind) || 'custom';
    const token = (row.verification_token as string | null) ?? null;
    const needsDns = kind === 'custom' && !row.verified_at && !!token;
    return {
      id: row.id as string,
      hostname,
      kind,
      isPrimary: Boolean(row.is_primary),
      verifiedAt: row.verified_at ? new Date(row.verified_at as Date).toISOString() : null,
      verificationToken: kind === 'custom' ? token : null,
      verificationMethod: String(row.verification_method ?? (kind === 'subdomain' ? 'platform' : 'dns_txt')),
      dnsRecordName: needsDns ? `_plentywise.${hostname}` : null,
      dnsRecordValue: needsDns ? `plentywise-verify=${token}` : null,
      lastCheckedAt: row.last_checked_at
        ? new Date(row.last_checked_at as Date).toISOString()
        : null,
      sslStatus: (String(row.ssl_status ?? 'none') as DomainSummary['sslStatus']),
      sslIssuedAt: row.ssl_issued_at
        ? new Date(row.ssl_issued_at as Date).toISOString()
        : null,
      sslExpiresAt: row.ssl_expires_at
        ? new Date(row.ssl_expires_at as Date).toISOString()
        : null,
      sslProvider: row.ssl_provider ? String(row.ssl_provider) : null,
      sslError: row.ssl_error ? String(row.ssl_error) : null,
    };
  }
}

/** Exported for tests — ensures managed subdomain slug aligns with tenant. */
export function assertCustomHostnameAllowed(hostname: string, tenantSlug: string): void {
  if (!isPlatformManagedSubdomain(hostname)) {
    return;
  }
  const slug = slugFromManagedSubdomain(hostname);
  if (slug !== tenantSlug) {
    throw new BadRequestException('Hostname does not match this tenant subdomain');
  }
}
