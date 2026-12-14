import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import path from 'node:path';
import { Client } from 'pg';
import { randomBytes } from 'node:crypto';
import type { CreateTenantRequest, TenantSummary } from '@plentywise/contracts';
import { controlDbConfigFromEnv, createDataSource } from '../database/data-source.factory';
import { runSqlMigrations } from '../database/sql-migration-runner';
import { DevSecretStore } from '../secrets/dev-secret-store';
import {
  isPlatformManagedSubdomain,
  isReservedTenantSlug,
  tenantSubdomainHostname,
} from '../tenancy/tenant-base-domain';
import { TenantConnectionRegistry } from '../tenancy/tenant-connection.registry';
import { StaffAuthService } from '../tenant-auth/staff-auth.service';
import { PolicyPackService } from '../entitlements/policy-pack.service';
import { ControlDataSourceService } from './control-data-source.service';
import { LandlordRegistryService } from './landlord-registry.service';
import { MetricsService } from '../observability/metrics.service';

@Injectable()
export class ProvisioningService {
  private readonly logger = new Logger(ProvisioningService.name);

  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly registry: LandlordRegistryService,
    private readonly secrets: DevSecretStore,
    private readonly tenantConnections: TenantConnectionRegistry,
    private readonly metrics: MetricsService,
    private readonly staffAuth: StaffAuthService,
    private readonly policyPacks: PolicyPackService,
  ) {}

  async createTenant(input: CreateTenantRequest): Promise<TenantSummary> {
    const ds = await this.controlDb.getDataSource();
    const operationKey = 'provision-db-v1';
    const slug = input.slug.trim().toLowerCase();

    if (isReservedTenantSlug(slug)) {
      throw new BadRequestException(`Slug "${slug}" is reserved for platform use`);
    }

    const subdomainHost = tenantSubdomainHostname(slug);
    const optionalCustom = input.primaryHostname?.trim().toLowerCase() || null;
    if (optionalCustom && optionalCustom !== subdomainHost) {
      if (isPlatformManagedSubdomain(optionalCustom)) {
        throw new BadRequestException(
          `Primary hostname must be the platform subdomain ${subdomainHost}, or a custom domain outside ${process.env.TENANT_BASE_DOMAIN ?? 'school.plentywise.local'}`,
        );
      }
    }

    const existing = await ds.query(`SELECT id FROM tenants WHERE slug = $1`, [slug]);
    if (existing[0]) {
      return (await this.registry.getTenant(existing[0].id as string))!;
    }

    const inserted: Array<{ id: string }> = await ds.query(
      `
      INSERT INTO tenants (slug, display_name, status, plan_code, school_type)
      VALUES ($1, $2, 'requested', $3, $4)
      RETURNING id
      `,
      [slug, input.displayName, input.planCode, input.schoolType ?? 'government'],
    );
    const tenantId = inserted[0].id as string;

    await ds.query(
      `
      INSERT INTO tenant_domains (tenant_id, hostname, is_primary, verified_at, kind, verification_method)
      VALUES ($1, $2, TRUE, NOW(), 'subdomain', 'platform')
      `,
      [tenantId, subdomainHost],
    );

    if (optionalCustom && optionalCustom !== subdomainHost) {
      await ds.query(
        `
        INSERT INTO tenant_domains (
          tenant_id, hostname, is_primary, verified_at, kind, verification_token, verification_method
        )
        VALUES ($1, $2, FALSE, NULL, 'custom', $3, 'dns_txt')
        `,
        [tenantId, optionalCustom, randomBytes(16).toString('hex')],
      );
    }

    await ds.query(
      `
      INSERT INTO subscriptions (tenant_id, plan_code, status)
      VALUES ($1, $2, 'pending')
      `,
      [tenantId, input.planCode],
    );

    await ds.query(
      `
      INSERT INTO provisioning_jobs (tenant_id, operation_key, state)
      VALUES ($1, $2, 'queued')
      ON CONFLICT (tenant_id, operation_key) DO NOTHING
      `,
      [tenantId, operationKey],
    );

    await this.runProvisioningJob(tenantId, operationKey);
    return (await this.registry.getTenant(tenantId))!;
  }

  async runProvisioningJob(tenantId: string, operationKey: string): Promise<void> {
    const ds = await this.controlDb.getDataSource();
    const tenants: Array<{ slug: string }> = await ds.query(
      `SELECT slug FROM tenants WHERE id = $1`,
      [tenantId],
    );
    const slug = tenants[0]?.slug;
    if (!slug) {
      throw new Error(`Tenant ${tenantId} not found`);
    }

    await ds.query(
      `UPDATE tenants SET status = 'provisioning', updated_at = NOW() WHERE id = $1`,
      [tenantId],
    );
    await ds.query(
      `
      UPDATE provisioning_jobs
      SET state = 'running',
          updated_at = NOW(),
          attempt_count = attempt_count + 1,
          next_attempt_at = NULL
      WHERE tenant_id = $1 AND operation_key = $2
      `,
      [tenantId, operationKey],
    );

    try {
      await this.executeProvisioning(tenantId, slug, operationKey);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Provisioning failed for ${slug}: ${message}`);
      await ds.query(
        `
        UPDATE provisioning_jobs
        SET state = 'failed',
            error_code = 'PROVISION_FAILED',
            error_message = $3,
            next_attempt_at = NOW() + INTERVAL '1 minute',
            updated_at = NOW()
        WHERE tenant_id = $1 AND operation_key = $2
        `,
        [tenantId, operationKey, message.slice(0, 2000)],
      );
      await ds.query(
        `UPDATE tenants SET status = 'failed', updated_at = NOW() WHERE id = $1 AND status <> 'active'`,
        [tenantId],
      );
      throw error;
    }
  }

  async retryFailedJobs(limit = 10): Promise<Array<{ tenantId: string; operationKey: string }>> {
    const ds = await this.controlDb.getDataSource();
    const rows: Array<{ tenant_id: string; operation_key: string }> = await ds.query(
      `
      SELECT tenant_id, operation_key
      FROM provisioning_jobs
      WHERE state IN ('failed', 'queued')
        AND (next_attempt_at IS NULL OR next_attempt_at <= NOW())
        AND attempt_count < 5
      ORDER BY updated_at ASC
      LIMIT $1
      `,
      [limit],
    );
    const retried: Array<{ tenantId: string; operationKey: string }> = [];
    for (const row of rows) {
      try {
        await this.runProvisioningJob(row.tenant_id, row.operation_key);
        retried.push({ tenantId: row.tenant_id, operationKey: row.operation_key });
      } catch {
        // failure already recorded on the job row
      }
    }
    return retried;
  }

  async retryTenant(tenantId: string): Promise<TenantSummary> {
    const ds = await this.controlDb.getDataSource();
    const jobs: Array<{ operation_key: string }> = await ds.query(
      `
      SELECT operation_key FROM provisioning_jobs
      WHERE tenant_id = $1 AND state IN ('failed', 'queued')
      ORDER BY updated_at DESC
      LIMIT 1
      `,
      [tenantId],
    );
    const operationKey = jobs[0]?.operation_key ?? 'provision-db-v1';
    await ds.query(
      `
      INSERT INTO provisioning_jobs (tenant_id, operation_key, state, next_attempt_at)
      VALUES ($1, $2, 'queued', NOW())
      ON CONFLICT (tenant_id, operation_key) DO UPDATE SET
        state = 'queued',
        next_attempt_at = NOW(),
        error_code = NULL,
        error_message = NULL,
        updated_at = NOW()
      `,
      [tenantId, operationKey],
    );
    await this.runProvisioningJob(tenantId, operationKey);
    return (await this.registry.getTenant(tenantId))!;
  }

  private async executeProvisioning(
    tenantId: string,
    slug: string,
    operationKey: string,
  ): Promise<void> {
    const ds = await this.controlDb.getDataSource();
    const control = controlDbConfigFromEnv();
    const dbName = `pw_tenant_${slug.replace(/-/g, '_')}`;
    const dbUsername = `pw_${slug.replace(/-/g, '_')}`.slice(0, 63);
    const dbPassword = randomBytes(24).toString('base64url');
    const secretRef = `tenant-db/${slug}/password`;

    const admin = new Client({
      host: control.host,
      port: control.port,
      user: control.username,
      password: control.password,
      database: 'postgres',
    });

    try {
      await admin.connect();
      const dbExists = await admin.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [dbName]);
      if (dbExists.rowCount === 0) {
        await admin.query(`CREATE DATABASE ${quoteIdent(dbName)}`);
      }

      const roleExists = await admin.query(`SELECT 1 FROM pg_roles WHERE rolname = $1`, [dbUsername]);
      if (roleExists.rowCount === 0) {
        await admin.query(
          `CREATE ROLE ${quoteIdent(dbUsername)} LOGIN PASSWORD '${dbPassword.replace(/'/g, "''")}'`,
        );
      } else {
        await admin.query(
          `ALTER ROLE ${quoteIdent(dbUsername)} WITH PASSWORD '${dbPassword.replace(/'/g, "''")}'`,
        );
      }
      await admin.query(
        `GRANT ALL PRIVILEGES ON DATABASE ${quoteIdent(dbName)} TO ${quoteIdent(dbUsername)}`,
      );
    } finally {
      await admin.end();
    }

    await this.secrets.put(secretRef, dbPassword);

    const tenantDs = createDataSource({
      host: control.host,
      port: control.port,
      username: control.username,
      password: control.password,
      database: dbName,
    });
    await tenantDs.initialize();
    let schemaVersion = 'V001';
    try {
      await tenantDs.query(`GRANT ALL ON SCHEMA public TO ${quoteIdent(dbUsername)}`);
      await tenantDs.query(
        `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO ${quoteIdent(dbUsername)}`,
      );
      const migrationsDir = path.join(__dirname, '../database/migrations/tenant');
      const applied = await runSqlMigrations(tenantDs, migrationsDir);
      this.logger.log(
        `Tenant ${slug} migrations applied: ${applied.join(', ') || 'none (already current)'}`,
      );
      const versionRows: Array<{ id: string }> = await tenantDs.query(
        `SELECT id FROM schema_migrations ORDER BY id DESC LIMIT 1`,
      );
      schemaVersion = versionRows[0]?.id?.replace(/\.sql$/, '') ?? 'V001';
    } finally {
      await tenantDs.destroy();
    }

    await ds.query(
      `
      INSERT INTO tenant_database_registry (
        tenant_id, db_name, db_host, db_port, db_username, secret_ref, schema_version, state
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'ready')
      ON CONFLICT (tenant_id) DO UPDATE SET
        db_name = EXCLUDED.db_name,
        db_host = EXCLUDED.db_host,
        db_port = EXCLUDED.db_port,
        db_username = EXCLUDED.db_username,
        secret_ref = EXCLUDED.secret_ref,
        schema_version = EXCLUDED.schema_version,
        state = 'ready',
        updated_at = NOW()
      `,
      [tenantId, dbName, control.host, control.port, dbUsername, secretRef, schemaVersion],
    );

    await this.tenantConnections.getOrCreate(tenantId, {
      host: control.host,
      port: control.port,
      username: dbUsername,
      password: dbPassword,
      database: dbName,
    });

    await this.staffAuth.ensureBootstrapAdmin(tenantId, slug);
    const summary = await this.registry.getTenant(tenantId);
    if (summary) {
      await this.policyPacks.applyToTenant(tenantId, summary.schoolType);
    }

    await ds.query(`UPDATE tenants SET status = 'active', updated_at = NOW() WHERE id = $1`, [
      tenantId,
    ]);
    await ds.query(
      `
      UPDATE provisioning_jobs
      SET state = 'succeeded', updated_at = NOW(), error_code = NULL, error_message = NULL, next_attempt_at = NULL
      WHERE tenant_id = $1 AND operation_key = $2
      `,
      [tenantId, operationKey],
    );
    this.metrics.increment('tenants.provisioned');
  }

  async assertTenantDbIsolated(tenantIdA: string, tenantIdB: string): Promise<boolean> {
    const ds = await this.controlDb.getDataSource();
    const rows: Array<{ tenant_id: string; db_name: string }> = await ds.query(
      `SELECT tenant_id::text, db_name FROM tenant_database_registry WHERE tenant_id = ANY($1::uuid[])`,
      [[tenantIdA, tenantIdB]],
    );
    if (rows.length !== 2) {
      return false;
    }
    return rows[0].db_name !== rows[1].db_name;
  }
}

function quoteIdent(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}
