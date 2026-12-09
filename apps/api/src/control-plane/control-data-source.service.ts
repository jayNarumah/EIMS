import { Injectable, OnModuleDestroy } from '@nestjs/common';
import path from 'node:path';
import { DataSource } from 'typeorm';
import { controlDbConfigFromEnv, createDataSource } from '../database/data-source.factory';
import { runSqlMigrations } from '../database/sql-migration-runner';

@Injectable()
export class ControlDataSourceService implements OnModuleDestroy {
  private dataSource: DataSource | null = null;

  async ensureInitialized(): Promise<DataSource> {
    if (this.dataSource?.isInitialized) {
      return this.dataSource;
    }
    this.dataSource = createDataSource(controlDbConfigFromEnv());
    await this.dataSource.initialize();
    const migrationsDir = path.join(__dirname, '../database/migrations/control');
    await runSqlMigrations(this.dataSource, migrationsDir);
    return this.dataSource;
  }

  async getDataSource(): Promise<DataSource> {
    return this.ensureInitialized();
  }

  async onModuleDestroy() {
    if (this.dataSource?.isInitialized) {
      await this.dataSource.destroy();
    }
  }
}
