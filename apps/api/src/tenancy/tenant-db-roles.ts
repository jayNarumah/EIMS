import { controlDbConfigFromEnv, type DbConnectionConfig } from '../database/data-source.factory';
import { isDevRuntime } from '../common/secure-compare';

/**
 * SEC-B04: runtime app roles stay least-privilege; schema migrations use a
 * dedicated migrator identity (never the per-tenant app password).
 */
export function resolveTenantMigratorConfig(): DbConnectionConfig {
  const control = controlDbConfigFromEnv();
  const user = (process.env.TENANT_MIGRATOR_USER ?? '').trim();
  const password = (process.env.TENANT_MIGRATOR_PASSWORD ?? '').trim();

  if (user && password) {
    return {
      host: control.host,
      port: control.port,
      username: user,
      password,
      database: control.database,
    };
  }

  if (!isDevRuntime()) {
    throw new Error(
      'TENANT_MIGRATOR_USER and TENANT_MIGRATOR_PASSWORD are required outside development (SEC-B04)',
    );
  }

  // Local/dev: control role doubles as migrator; production must set dedicated credentials.
  return control;
}

export function quoteIdent(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/** SQL statements to lock the tenant app role to DML after migrator owns objects. */
export function tenantAppRoleHardenSql(appRole: string): string[] {
  const role = quoteIdent(appRole);
  return [
    `REVOKE ALL ON SCHEMA public FROM PUBLIC`,
    `GRANT USAGE ON SCHEMA public TO ${role}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role}`,
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role}`,
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${role}`,
  ];
}
