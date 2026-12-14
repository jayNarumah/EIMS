import { Client } from 'pg';
import { ControlDataSourceService } from './control-data-source.service';
import { LandlordRegistryService } from './landlord-registry.service';
import { ProvisioningService } from './provisioning.service';
import { DevSecretStore } from '../secrets/dev-secret-store';
import { TenantConnectionRegistry } from '../tenancy/tenant-connection.registry';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import { RateLimitService } from '../common/rate-limit.service';
import { StaffAuthService } from '../tenant-auth/staff-auth.service';
import { TenantSettingsService } from '../settings/tenant-settings.service';
import { PolicyPackService } from '../entitlements/policy-pack.service';
import { MetricsService } from '../observability/metrics.service';
import { controlDbConfigFromEnv, createDataSource } from '../database/data-source.factory';
import { TenantResolutionError } from '@plentywise/tenant-context';
import path from 'node:path';
import os from 'node:os';

const describeDb = process.env['SKIP_DB_TESTS'] === 'true' ? describe.skip : describe;

describeDb('Provisioning dual-tenant isolation (R01/R02)', () => {
  const suffix = Date.now().toString(36);
  const secretDir = path.join(os.tmpdir(), `pw-secrets-${suffix}`);
  let provisioning: ProvisioningService;
  let registry: LandlordRegistryService;
  let controlDb: ControlDataSourceService;
  let tenantConnections: TenantConnectionRegistry;
  const createdDbNames: string[] = [];

  beforeAll(async () => {
    process.env['TENANT_BASE_DOMAIN'] = 'school.plentywise.local';
    process.env['SECRET_STORE_DIR'] = secretDir;
    controlDb = new ControlDataSourceService();
    const { RedisService } = await import('../redis/redis.service');
    const { CacheService } = await import('../redis/cache.service');
    const redis = new RedisService();
    await redis.onModuleInit();
    const cache = new CacheService(redis);
    registry = new LandlordRegistryService(controlDb, cache);
    tenantConnections = new TenantConnectionRegistry();
    const secrets = new DevSecretStore(secretDir);
    const tenantRuntime = new TenantRuntimeService(controlDb, secrets, tenantConnections);
    const staffAuth = new StaffAuthService(tenantRuntime, new RateLimitService(redis));
    const policyPacks = new PolicyPackService(new TenantSettingsService(tenantRuntime, cache));
    provisioning = new ProvisioningService(
      controlDb,
      registry,
      secrets,
      tenantConnections,
      new MetricsService(),
      staffAuth,
      policyPacks,
    );
    await controlDb.ensureInitialized();
  }, 60_000);

  afterAll(async () => {
    await tenantConnections.onModuleDestroy();
    await controlDb.onModuleDestroy();
    const control = controlDbConfigFromEnv();
    const admin = new Client({
      host: control.host,
      port: control.port,
      user: control.username,
      password: control.password,
      database: 'postgres',
    });
    await admin.connect();
    for (const dbName of createdDbNames) {
      await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(dbName)} WITH (FORCE)`).catch(() => undefined);
      const role = dbName.replace(/^pw_tenant_/, 'pw_');
      await admin.query(`DROP ROLE IF EXISTS ${quoteIdent(role)}`).catch(() => undefined);
    }
    await admin.end();
  }, 60_000);

  it('provisions two tenants with distinct DBs, denies unknown hosts, restores one independently', async () => {
    const a = await provisioning.createTenant({
      slug: `alpha-${suffix}`,
      displayName: 'Alpha School',
      planCode: 'starter',
      adminEmail: `admin@alpha-${suffix}.school.local`,
      adminDisplayName: 'Alpha Admin',
      adminPassword: 'ChangeMeNow!',
    });
    const b = await provisioning.createTenant({
      slug: `beta-${suffix}`,
      displayName: 'Beta School',
      planCode: 'starter',
      adminEmail: `admin@beta-${suffix}.school.local`,
      adminDisplayName: 'Beta Admin',
      adminPassword: 'ChangeMeNow!',
    });

    expect(a.status).toBe('active');
    expect(b.status).toBe('active');
    expect(a.primaryHostname).toBe(`alpha-${suffix}.school.plentywise.local`);
    expect(b.primaryHostname).toBe(`beta-${suffix}.school.plentywise.local`);
    expect(a.schemaVersion).toMatch(/^V027/);
    expect(await provisioning.assertTenantDbIsolated(a.id, b.id)).toBe(true);

    const dbA = `pw_tenant_${a.slug.replace(/-/g, '_')}`;
    const dbB = `pw_tenant_${b.slug.replace(/-/g, '_')}`;
    const quarantine = `${dbA}_quarantine`;
    createdDbNames.push(dbA, dbB, quarantine);

    const resolvedA = await registry.resolveByHostname(`alpha-${suffix}.school.plentywise.local`);
    expect(resolvedA.tenantId).toBe(a.id);
    expect(resolvedA.dbName).not.toBeNull();
    expect(resolvedA.dbName).not.toEqual(
      (await registry.resolveByHostname(`beta-${suffix}.school.plentywise.local`)).dbName,
    );

    await expect(registry.resolveByHostname(`unknown-${suffix}.school.plentywise.local`)).rejects.toBeInstanceOf(
      TenantResolutionError,
    );

    expect(tenantConnections.getIfPresent(a.id)).toBeDefined();
    expect(tenantConnections.getIfPresent(b.id)).toBeDefined();
    expect(tenantConnections.getIfPresent(a.id)).not.toBe(tenantConnections.getIfPresent(b.id));

    // Independent restore: copy A into quarantine without touching B.
    // Close pools first — PostgreSQL TEMPLATE clone requires no sessions on source.
    await tenantConnections.destroyTenant(a.id);
    await tenantConnections.destroyTenant(b.id);

    const control = controlDbConfigFromEnv();
    const admin = new Client({
      host: control.host,
      port: control.port,
      user: control.username,
      password: control.password,
      database: 'postgres',
    });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(quarantine)} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${quoteIdent(quarantine)} TEMPLATE ${quoteIdent(dbA)}`);
    await admin.end();

    const qDs = createDataSource({ ...control, database: quarantine });
    const bDs = createDataSource({ ...control, database: dbB });
    await qDs.initialize();
    await bDs.initialize();
    const qSettings = await qDs.query(`SELECT count(*)::int AS c FROM settings`);
    const bSettings = await bDs.query(`SELECT count(*)::int AS c FROM settings`);
    expect(qSettings[0].c).toBeGreaterThan(0);
    expect(bSettings[0].c).toBeGreaterThan(0);
    await qDs.destroy();
    await bDs.destroy();
  }, 120_000);
});

function quoteIdent(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}
