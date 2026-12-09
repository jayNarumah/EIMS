import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createDataSource, type DbConnectionConfig } from '../database/data-source.factory';

@Injectable()
export class TenantConnectionRegistry implements OnModuleDestroy {
  private readonly pools = new Map<string, DataSource>();
  private readonly maxPools = Number(process.env.TENANT_POOL_MAX ?? 50);

  async getOrCreate(tenantId: string, config: DbConnectionConfig): Promise<DataSource> {
    const existing = this.pools.get(tenantId);
    if (existing?.isInitialized) {
      return existing;
    }
    if (this.pools.size >= this.maxPools) {
      const oldestKey = this.pools.keys().next().value as string | undefined;
      if (oldestKey) {
        const old = this.pools.get(oldestKey);
        this.pools.delete(oldestKey);
        if (old?.isInitialized) {
          await old.destroy();
        }
      }
    }
    const ds = createDataSource(config);
    await ds.initialize();
    this.pools.set(tenantId, ds);
    return ds;
  }

  /** INV-01: never return another tenant's connection. */
  getIfPresent(tenantId: string): DataSource | undefined {
    return this.pools.get(tenantId);
  }

  has(tenantId: string): boolean {
    return this.pools.has(tenantId);
  }

  async destroyTenant(tenantId: string): Promise<void> {
    const ds = this.pools.get(tenantId);
    this.pools.delete(tenantId);
    if (ds?.isInitialized) {
      await ds.destroy();
    }
  }

  async onModuleDestroy() {
    await Promise.all(
      [...this.pools.entries()].map(async ([, ds]) => {
        if (ds.isInitialized) {
          await ds.destroy();
        }
      }),
    );
    this.pools.clear();
  }
}
