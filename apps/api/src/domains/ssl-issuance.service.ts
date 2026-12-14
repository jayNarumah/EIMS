import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { PlatformAuditService } from '../auth/platform-audit.service';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';

/**
 * Issues TLS material for verified custom domains.
 * - DOMAIN_SSL_MODE=local (default): openssl self-signed certs under SECRET_STORE_DIR/ssl
 * - DOMAIN_SSL_MODE=acme: requires certbot + public DNS (fails honestly when unavailable)
 */
@Injectable()
export class SslIssuanceService {
  private readonly logger = new Logger(SslIssuanceService.name);

  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly audit: PlatformAuditService,
  ) {}

  async issue(tenantId: string, domainId: string, actorId: string) {
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT id, hostname, kind, verified_at, ssl_status
      FROM tenant_domains
      WHERE id = $1 AND tenant_id = $2
      `,
      [domainId, tenantId],
    );
    if (!rows.length) {
      throw new NotFoundException('Domain not found');
    }
    const domain = rows[0];
    if (!domain.verified_at) {
      throw new BadRequestException('Domain must be verified before SSL issuance');
    }
    if (String(domain.kind) === 'subdomain') {
      throw new BadRequestException('Platform subdomains use shared platform TLS; issue SSL on custom domains');
    }

    await ds.query(
      `UPDATE tenant_domains SET ssl_status = 'pending', ssl_error = NULL WHERE id = $1`,
      [domainId],
    );

    const mode = (process.env.DOMAIN_SSL_MODE ?? 'local').toLowerCase();
    try {
      const result =
        mode === 'acme'
          ? await this.issueAcme(String(domain.hostname))
          : this.issueLocal(String(domain.hostname));

      await ds.query(
        `
        UPDATE tenant_domains
        SET ssl_status = 'issued',
            ssl_issued_at = NOW(),
            ssl_expires_at = $2::timestamptz,
            ssl_cert_path = $3,
            ssl_key_path = $4,
            ssl_provider = $5,
            ssl_error = NULL
        WHERE id = $1
        `,
        [domainId, result.expiresAt, result.certPath, result.keyPath, result.provider],
      );
      await this.audit.record({
        actorId,
        action: 'domains.ssl.issue',
        resourceType: 'tenant_domain',
        resourceId: domainId,
        payload: { hostname: domain.hostname, provider: result.provider },
      });
      return {
        domainId,
        hostname: domain.hostname,
        status: 'issued',
        provider: result.provider,
        expiresAt: result.expiresAt,
        certPath: result.certPath,
      };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      this.logger.warn(`SSL issuance failed for ${domain.hostname}: ${text}`);
      await ds.query(
        `UPDATE tenant_domains SET ssl_status = 'failed', ssl_error = $2 WHERE id = $1`,
        [domainId, text],
      );
      throw new BadRequestException(`SSL issuance failed: ${text}`);
    }
  }

  private issueLocal(hostname: string): {
    certPath: string;
    keyPath: string;
    expiresAt: string;
    provider: string;
  } {
    const root = path.resolve(
      process.env.SECRET_STORE_DIR ?? './infra/secrets',
      'ssl',
      hostname.replace(/[^a-z0-9.-]/gi, '_'),
    );
    mkdirSync(root, { recursive: true });
    const keyPath = path.join(root, 'privkey.pem');
    const certPath = path.join(root, 'fullchain.pem');
    const days = Number(process.env.DOMAIN_SSL_LOCAL_DAYS ?? 90);
    const result = spawnSync(
      'openssl',
      [
        'req',
        '-x509',
        '-nodes',
        '-newkey',
        'rsa:2048',
        '-keyout',
        keyPath,
        '-out',
        certPath,
        '-days',
        String(days),
        '-subj',
        `/CN=${hostname}`,
        '-addext',
        `subjectAltName=DNS:${hostname}`,
      ],
      { encoding: 'utf8' },
    );
    if (result.status !== 0) {
      throw new Error(result.stderr || result.stdout || 'openssl failed');
    }
    if (!existsSync(certPath) || !existsSync(keyPath)) {
      throw new Error('openssl did not write certificate files');
    }
    const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
    return { certPath, keyPath, expiresAt, provider: 'local-openssl' };
  }

  /** WORK-01b: re-issue verified custom domains expiring within 30 days. */
  async renewDue(): Promise<{ processed: number; results: Array<{ domainId: string; ok: boolean; error?: string }> }> {
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT id, tenant_id, hostname
      FROM tenant_domains
      WHERE verified_at IS NOT NULL
        AND kind = 'custom'
        AND ssl_status IN ('issued', 'failed')
        AND (
          ssl_expires_at IS NULL
          OR ssl_expires_at <= NOW() + INTERVAL '30 days'
        )
      ORDER BY ssl_expires_at NULLS FIRST
      LIMIT 50
      `,
    );
    const results: Array<{ domainId: string; ok: boolean; error?: string }> = [];
    for (const row of rows) {
      try {
        await this.issue(String(row.tenant_id), String(row.id), '00000000-0000-0000-0000-000000000000');
        results.push({ domainId: String(row.id), ok: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`SSL renew failed for ${row.hostname}: ${message}`);
        results.push({ domainId: String(row.id), ok: false, error: message });
      }
    }
    return { processed: results.length, results };
  }

  private async issueAcme(hostname: string): Promise<{
    certPath: string;
    keyPath: string;
    expiresAt: string;
    provider: string;
  }> {
    const email = (process.env.ACME_EMAIL ?? '').trim();
    if (!email) {
      throw new Error('ACME_EMAIL is required for DOMAIN_SSL_MODE=acme');
    }
    const webroot = (process.env.ACME_WEBROOT ?? '').trim();
    const args = [
      'certonly',
      '--non-interactive',
      '--agree-tos',
      '-m',
      email,
      '-d',
      hostname,
    ];
    if (webroot) {
      args.push('--webroot', '-w', webroot);
    } else {
      args.push('--standalone');
    }
    const result = spawnSync('certbot', args, { encoding: 'utf8' });
    if (result.status !== 0) {
      throw new Error(result.stderr || result.stdout || 'certbot failed');
    }
    const live = `/etc/letsencrypt/live/${hostname}`;
    const certPath = path.join(live, 'fullchain.pem');
    const keyPath = path.join(live, 'privkey.pem');
    if (!existsSync(certPath)) {
      throw new Error(`certbot succeeded but ${certPath} is missing`);
    }
    // Let's Encrypt certs are ~90 days.
    const expiresAt = new Date(Date.now() + 90 * 86_400_000).toISOString();
    // Touch a marker for auditability in local stores.
    writeFileSync(path.join(live, '.plentywise-issued'), new Date().toISOString());
    return { certPath, keyPath, expiresAt, provider: 'letsencrypt-acme' };
  }
}
