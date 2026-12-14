import { Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import path from 'node:path';
import type { DataSource } from 'typeorm';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import { createDataSource } from '../database/data-source.factory';
import { runSqlMigrations } from '../database/sql-migration-runner';
import { SECRET_STORE, type SecretStore } from '../secrets/secret-store';
import { resolveTenantMigratorConfig, tenantAppRoleHardenSql } from './tenant-db-roles';
import { TenantConnectionRegistry } from './tenant-connection.registry';

@Injectable()
export class TenantRuntimeService {
  private readonly logger = new Logger(TenantRuntimeService.name);
  private readonly migrated = new Set<string>();

  constructor(
    private readonly controlDb: ControlDataSourceService,
    @Inject(SECRET_STORE) private readonly secrets: SecretStore,
    private readonly pools: TenantConnectionRegistry,
  ) {}

  async getDataSource(tenantId: string): Promise<DataSource> {
    await this.ensureMigrations(tenantId);

    const existing = this.pools.getIfPresent(tenantId);
    if (existing?.isInitialized) {
      return existing;
    }

    const registry = await this.getRegistry(tenantId);
    const password = await this.secrets.get(registry.secret_ref);
    if (!password) {
      throw new ServiceUnavailableException('Tenant database secret missing');
    }

    return this.pools.getOrCreate(tenantId, {
      host: registry.db_host,
      port: registry.db_port,
      username: registry.db_username,
      password,
      database: registry.db_name,
    });
  }

  /**
   * SEC-B04: migrations run as the dedicated migrator identity, not the tenant app role
   * and not (in production) the control-plane login used for landlord data.
   */
  async ensureMigrations(tenantId: string): Promise<string[]> {
    if (this.migrated.has(tenantId)) {
      return [];
    }
    const registry = await this.getRegistry(tenantId);
    const migrator = resolveTenantMigratorConfig();
    const adminDs = createDataSource({
      host: registry.db_host,
      port: registry.db_port,
      username: migrator.username,
      password: migrator.password,
      database: registry.db_name,
    });
    await adminDs.initialize();
    try {
      const migrationsDir = path.join(__dirname, '../database/migrations/tenant');
      const applied = await runSqlMigrations(adminDs, migrationsDir);
      if (applied.length) {
        this.logger.log(`Tenant ${tenantId} migrations applied: ${applied.join(', ')}`);
        for (const sql of tenantAppRoleHardenSql(registry.db_username)) {
          try {
            await adminDs.query(sql);
          } catch (error) {
            this.logger.warn(
              `Tenant ${tenantId} role harden skipped: ${
                error instanceof Error ? error.message : String(error)
              }`,
            );
          }
        }
        const latest = applied[applied.length - 1]?.replace(/\.sql$/, '') ?? null;
        if (latest) {
          const ds = await this.controlDb.getDataSource();
          await ds.query(
            `UPDATE tenant_database_registry SET schema_version = $2, updated_at = NOW() WHERE tenant_id = $1`,
            [tenantId, latest],
          );
        }
      }
      this.migrated.add(tenantId);
      return applied;
    } finally {
      await adminDs.destroy();
    }
  }

  private async getRegistry(tenantId: string) {
    const ds = await this.controlDb.getDataSource();
    const rows: Array<{
      db_name: string;
      db_host: string;
      db_port: number;
      db_username: string;
      secret_ref: string;
      state: string;
    }> = await ds.query(
      `
      SELECT db_name, db_host, db_port, db_username, secret_ref, state
      FROM tenant_database_registry
      WHERE tenant_id = $1
      `,
      [tenantId],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundException('Tenant database registry entry not found');
    }
    if (row.state !== 'ready') {
      throw new ServiceUnavailableException(`Tenant database is not ready (state=${row.state})`);
    }
    return row;
  }
}
