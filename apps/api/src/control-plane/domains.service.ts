import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { promises as dns } from 'node:dns';
import { randomBytes } from 'node:crypto';
import type { CreateDomainRequest, DomainSummary } from '@plentywise/contracts';
import { PlatformAuditService } from '../auth/platform-audit.service';
import { ControlDataSourceService } from './control-data-source.service';

@Injectable()
export class DomainsService {
  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly audit: PlatformAuditService,
  ) {}

  async list(tenantId: string): Promise<DomainSummary[]> {
    await this.assertTenant(tenantId);
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT id, hostname, is_primary, verified_at, verification_token, verification_method, last_checked_at
      FROM tenant_domains
      WHERE tenant_id = $1
      ORDER BY is_primary DESC, hostname ASC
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
    await this.assertTenant(tenantId);
    const hostname = input.hostname.trim().toLowerCase();
    if (!/^[a-z0-9.-]+$/.test(hostname) || hostname.includes('..')) {
      throw new BadRequestException('Invalid hostname');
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
          tenant_id, hostname, is_primary, verified_at, verification_token, verification_method
        )
        VALUES ($1, $2, $3, NULL, $4, 'dns_txt')
        RETURNING id, hostname, is_primary, verified_at, verification_token, verification_method, last_checked_at
        `,
        [tenantId, hostname, input.isPrimary ?? false, token],
      );
      const domain = this.toSummary(rows[0]);
      await this.audit.record({
        actorId,
        action: 'domains.create',
        resourceType: 'tenant_domain',
        resourceId: domain.id,
        payload: { tenantId, hostname },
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
      SELECT id, hostname, is_primary, verified_at, verification_token, verification_method, last_checked_at
      FROM tenant_domains
      WHERE id = $1 AND tenant_id = $2
      `,
      [domainId, tenantId],
    );
    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      throw new NotFoundException('Domain not found');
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
      SELECT id, hostname, is_primary, verified_at, verification_token, verification_method, last_checked_at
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
    return domain;
  }

  private async checkDnsChallenge(hostname: string, token: string): Promise<boolean> {
    const expected = `plentywise-verify=${token}`;
    const recordName = `_plentywise.${hostname}`;

    // Local/dev hostnames cannot publish public DNS TXT records.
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

  private async assertTenant(tenantId: string) {
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(`SELECT id FROM tenants WHERE id = $1`, [tenantId]);
    if (!rows[0]) {
      throw new NotFoundException('Tenant not found');
    }
  }

  private toSummary(row: Record<string, unknown>): DomainSummary {
    const hostname = String(row.hostname);
    const token = (row.verification_token as string | null) ?? null;
    return {
      id: row.id as string,
      hostname,
      isPrimary: Boolean(row.is_primary),
      verifiedAt: row.verified_at ? new Date(row.verified_at as Date).toISOString() : null,
      verificationToken: token,
      verificationMethod: String(row.verification_method ?? 'dns_txt'),
      dnsRecordName: token ? `_plentywise.${hostname}` : null,
      dnsRecordValue: token ? `plentywise-verify=${token}` : null,
      lastCheckedAt: row.last_checked_at
        ? new Date(row.last_checked_at as Date).toISOString()
        : null,
    };
  }
}
