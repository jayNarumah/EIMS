import { Injectable } from '@nestjs/common';
import {
  assertActiveTenant,
  TenantResolutionError,
  type ResolvedTenant,
} from '@plentywise/tenant-context';
import type { TenantSummary } from '@plentywise/contracts';
import { CacheKeys, CacheService, CacheTtlMs } from '../redis/cache.service';
import { ControlDataSourceService } from './control-data-source.service';

interface TenantRow {
  id: string;
  slug: string;
  display_name: string;
  status: string;
  plan_code: string | null;
  school_type: string;
  created_at: Date;
  hostname: string | null;
  db_name: string | null;
  schema_version: string | null;
}

@Injectable()
export class LandlordRegistryService {
  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly cache: CacheService,
  ) {}

  async listTenants(): Promise<TenantSummary[]> {
    const ds = await this.controlDb.getDataSource();
    const rows: TenantRow[] = await ds.query(`
      SELECT t.id, t.slug, t.display_name, t.status, t.plan_code,
             COALESCE(t.school_type, 'government') AS school_type, t.created_at,
             d.hostname, r.db_name, r.schema_version
      FROM tenants t
      LEFT JOIN tenant_domains d ON d.tenant_id = t.id AND d.is_primary = TRUE
      LEFT JOIN tenant_database_registry r ON r.tenant_id = t.id
      ORDER BY t.created_at ASC
    `);
    return rows.map((row) => this.toSummary(row));
  }

  async getTenant(id: string): Promise<TenantSummary | null> {
    const ds = await this.controlDb.getDataSource();
    const rows: TenantRow[] = await ds.query(
      `
      SELECT t.id, t.slug, t.display_name, t.status, t.plan_code,
             COALESCE(t.school_type, 'government') AS school_type, t.created_at,
             d.hostname, r.db_name, r.schema_version
      FROM tenants t
      LEFT JOIN tenant_domains d ON d.tenant_id = t.id AND d.is_primary = TRUE
      LEFT JOIN tenant_database_registry r ON r.tenant_id = t.id
      WHERE t.id = $1
      `,
      [id],
    );
    return rows[0] ? this.toSummary(rows[0]) : null;
  }

  async updateSchoolType(id: string, schoolType: TenantSummary['schoolType']): Promise<TenantSummary> {
    const ds = await this.controlDb.getDataSource();
    const rows: TenantRow[] = await ds.query(
      `
      UPDATE tenants
      SET school_type = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING id, slug, display_name, status, plan_code, school_type, created_at
      `,
      [id, schoolType],
    );
    if (!rows[0]) {
      throw new Error(`Tenant ${id} not found`);
    }
    await this.cache.invalidateEntitlements(id);
    await this.cache.invalidateBranding(id);
    const refreshed = await this.getTenant(id);
    if (!refreshed) {
      throw new Error(`Tenant ${id} not found after school type update`);
    }
    return refreshed;
  }

  async resolveByHostname(hostname: string): Promise<ResolvedTenant> {
    const host = hostname.trim().toLowerCase();
    const cacheKey = CacheKeys.host(host);
    const cached = await this.cache.getJson<ResolvedTenant>(cacheKey);
    if (cached) {
      return assertActiveTenant(cached);
    }

    const ds = await this.controlDb.getDataSource();
    const rows: Array<{
      id: string;
      slug: string;
      status: string;
      hostname: string;
      db_name: string | null;
    }> = await ds.query(
      `
      SELECT t.id, t.slug, t.status, d.hostname, r.db_name
      FROM tenant_domains d
      INNER JOIN tenants t ON t.id = d.tenant_id
      LEFT JOIN tenant_database_registry r ON r.tenant_id = t.id
      WHERE lower(d.hostname) = lower($1) AND d.verified_at IS NOT NULL
      `,
      [host],
    );
    const row = rows[0];
    if (!row) {
      throw new TenantResolutionError(`Unknown host: ${hostname}`, 'UNKNOWN_HOST');
    }
    const resolved: ResolvedTenant = {
      tenantId: row.id,
      slug: row.slug,
      status: row.status,
      primaryHostname: row.hostname,
      dbName: row.db_name,
      storagePrefix: `tenants/${row.slug}`,
      cachePrefix: `tenant:${row.slug}`,
      source: 'verified_domain',
    };
    const active = assertActiveTenant(resolved);
    await this.cache.setJson(cacheKey, active, CacheTtlMs.host);
    await this.cache.rememberHost(active.tenantId, host);
    return active;
  }

  private toSummary(row: TenantRow): TenantSummary {
    return {
      id: row.id,
      slug: row.slug,
      displayName: row.display_name,
      status: row.status as TenantSummary['status'],
      primaryHostname: row.hostname,
      planCode: row.plan_code,
      schoolType: (row.school_type || 'government') as TenantSummary['schoolType'],
      schemaVersion: row.schema_version,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }
}
