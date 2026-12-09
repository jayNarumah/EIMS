import path from 'node:path';
import { Client } from 'pg';
import { createDataSource, controlDbConfigFromEnv } from './data-source.factory';
import { runSqlMigrations } from './sql-migration-runner';
import { TenantConnectionRegistry } from '../tenancy/tenant-connection.registry';

const describeDb = process.env.SKIP_DB_TESTS === 'true' ? describe.skip : describe;

describeDb('TypeORM dual DataSource isolation (INV-01 proof)', () => {
  const control = controlDbConfigFromEnv();
  const suffix = Date.now().toString(36);
  const tenantA = `pw_proof_a_${suffix}`;
  const tenantB = `pw_proof_b_${suffix}`;

  afterAll(async () => {
    const admin = new Client({
      host: control.host,
      port: control.port,
      user: control.username,
      password: control.password,
      database: 'postgres',
    });
    await admin.connect();
    for (const db of [tenantA, tenantB]) {
      await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(db)} WITH (FORCE)`).catch(() => undefined);
    }
    await admin.end();
  });

  it('runs independent migrations and never reuses connections across tenants', async () => {
    const admin = new Client({
      host: control.host,
      port: control.port,
      user: control.username,
      password: control.password,
      database: 'postgres',
    });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${quoteIdent(tenantA)}`);
    await admin.query(`CREATE DATABASE ${quoteIdent(tenantB)}`);
    await admin.end();

    const controlDs = createDataSource(control);
    await controlDs.initialize();
    const controlMigrations = path.join(__dirname, 'migrations/control');
    await runSqlMigrations(controlDs, controlMigrations);

    const tenantMigrations = path.join(__dirname, 'migrations/tenant');
    const dsA = createDataSource({ ...control, database: tenantA });
    const dsB = createDataSource({ ...control, database: tenantB });
    await dsA.initialize();
    await dsB.initialize();
    await runSqlMigrations(dsA, tenantMigrations);
    await runSqlMigrations(dsB, tenantMigrations);

    await dsA.query(
      `INSERT INTO settings (key, scope_type, value_json, value_type) VALUES ('proof.marker', 'tenant', '"A"'::jsonb, 'string')`,
    );

    const aMarkers = await dsA.query(`SELECT value_json FROM settings WHERE key = 'proof.marker'`);
    const bMarkers = await dsB.query(`SELECT value_json FROM settings WHERE key = 'proof.marker'`);
    expect(aMarkers).toHaveLength(1);
    expect(bMarkers).toHaveLength(0);

    const registry = new TenantConnectionRegistry();
    await registry.getOrCreate('tenant-a', { ...control, database: tenantA });
    await registry.getOrCreate('tenant-b', { ...control, database: tenantB });
    expect(registry.getIfPresent('tenant-a')).not.toBe(registry.getIfPresent('tenant-b'));
    expect(registry.getIfPresent('tenant-a')?.options).toMatchObject({ database: tenantA });
    expect(registry.getIfPresent('tenant-b')?.options).toMatchObject({ database: tenantB });

    await registry.onModuleDestroy();
    await dsA.destroy();
    await dsB.destroy();
    await controlDs.destroy();
  }, 60_000);
});

function quoteIdent(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}
