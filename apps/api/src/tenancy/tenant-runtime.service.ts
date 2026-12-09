import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import path from 'node:path';
import type { DataSource } from 'typeorm';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import { controlDbConfigFromEnv, createDataSource } from '../database/data-source.factory';
import { runSqlMigrations } from '../database/sql-migration-runner';
import { DevSecretStore } from '../secrets/dev-secret-store';
import { TenantConnectionRegistry } from './tenant-connection.registry';

@Injectable()
export class TenantRuntimeService {
  private readonly logger = new Logger(TenantRuntimeService.name);
  private readonly migrated = new Set<string>();

  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly secrets: DevSecretStore,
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

  async ensureMigrations(tenantId: string): Promise<string[]> {
    if (this.migrated.has(tenantId)) {
      return [];
    }
    const registry = await this.getRegistry(tenantId);
    const control = controlDbConfigFromEnv();
    const adminDs = createDataSource({
      host: registry.db_host,
      port: registry.db_port,
      username: control.username,
      password: control.password,
      database: registry.db_name,
    });
    await adminDs.initialize();
    try {
      const migrationsDir = path.join(__dirname, '../database/migrations/tenant');
      const applied = await runSqlMigrations(adminDs, migrationsDir);
      if (applied.length) {
        this.logger.log(`Tenant ${tenantId} migrations applied: ${applied.join(', ')}`);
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
