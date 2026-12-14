import { resolveTenantMigratorConfig, tenantAppRoleHardenSql } from './tenant-db-roles';

describe('tenant-db-roles (SEC-B04)', () => {
  const previous = { ...process.env };

  afterEach(() => {
    process.env = { ...previous };
  });

  it('uses dedicated migrator credentials when set', () => {
    process.env.NODE_ENV = 'test';
    process.env.CONTROL_DB_USER = 'plentywise';
    process.env.CONTROL_DB_PASSWORD = 'plentywise_dev_password';
    process.env.TENANT_MIGRATOR_USER = 'pw_migrator';
    process.env.TENANT_MIGRATOR_PASSWORD = 'migrator-secret';
    const cfg = resolveTenantMigratorConfig();
    expect(cfg.username).toBe('pw_migrator');
    expect(cfg.password).toBe('migrator-secret');
  });

  it('falls back to control credentials only in development/test', () => {
    process.env.NODE_ENV = 'test';
    delete process.env.TENANT_MIGRATOR_USER;
    delete process.env.TENANT_MIGRATOR_PASSWORD;
    process.env.CONTROL_DB_USER = 'plentywise';
    process.env.CONTROL_DB_PASSWORD = 'plentywise_dev_password';
    const cfg = resolveTenantMigratorConfig();
    expect(cfg.username).toBe('plentywise');
  });

  it('refuses missing migrator outside development', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.TENANT_MIGRATOR_USER;
    delete process.env.TENANT_MIGRATOR_PASSWORD;
    expect(() => resolveTenantMigratorConfig()).toThrow(/TENANT_MIGRATOR/);
  });

  it('emits DML-only grants for the app role', () => {
    const sql = tenantAppRoleHardenSql('pw_demo');
    expect(sql.some((line) => line.includes('SELECT, INSERT, UPDATE, DELETE'))).toBe(true);
    expect(sql.some((line) => /GRANT ALL ON SCHEMA/.test(line))).toBe(false);
  });
});
