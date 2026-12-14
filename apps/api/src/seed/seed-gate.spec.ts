import { shouldRunDemoSeed } from './seed-gate';
import { DEMO_OVERSIGHT_ORGS, DEMO_OVERSIGHT_USERS, DEMO_TENANT } from './demo-fixture';

describe('shouldRunDemoSeed', () => {
  it('never runs in production', () => {
    expect(
      shouldRunDemoSeed({
        NODE_ENV: 'production',
        SEED_DEMO_DATA: 'true',
        ALLOW_DEV_DEFAULTS: 'true',
      }),
    ).toBe(false);
  });

  it('requires SEED_DEMO_DATA=true', () => {
    expect(shouldRunDemoSeed({ NODE_ENV: 'development' })).toBe(false);
    expect(shouldRunDemoSeed({ NODE_ENV: 'development', SEED_DEMO_DATA: 'false' })).toBe(false);
  });

  it('runs in development when enabled', () => {
    expect(shouldRunDemoSeed({ NODE_ENV: 'development', SEED_DEMO_DATA: 'true' })).toBe(true);
  });

  it('runs outside development only with ALLOW_DEV_DEFAULTS', () => {
    expect(shouldRunDemoSeed({ NODE_ENV: 'staging', SEED_DEMO_DATA: 'true' })).toBe(false);
    expect(
      shouldRunDemoSeed({
        NODE_ENV: 'staging',
        SEED_DEMO_DATA: 'true',
        ALLOW_DEV_DEFAULTS: 'true',
      }),
    ).toBe(true);
  });
});

describe('demo fixtures', () => {
  it('scopes demo data to Zamfara oversight hierarchy', () => {
    expect(DEMO_TENANT.slug).toBe('gusau-model');
    expect(DEMO_TENANT.jurisdictionCode).toBe('NG-ZA-GUS');
    expect(DEMO_OVERSIGHT_ORGS.map((o) => o.code)).toEqual([
      'fmoe',
      'moe-zamfara',
      'ubec-zamfara',
      'zsubeb',
      'lgea-gusau',
      'lgea-kaura-namoda',
      'lgea-talata-mafara',
      'educate-zamfara',
    ]);
    expect(DEMO_OVERSIGHT_ORGS.find((o) => o.code === 'moe-zamfara')?.name).toContain(
      'Ministry of Education',
    );
    expect(DEMO_OVERSIGHT_ORGS.find((o) => o.code === 'ubec-zamfara')?.parentCode).toBe(
      'moe-zamfara',
    );
    expect(DEMO_OVERSIGHT_ORGS.find((o) => o.code === 'zsubeb')?.parentCode).toBe('ubec-zamfara');
    expect(DEMO_OVERSIGHT_ORGS.find((o) => o.code === 'lgea-gusau')?.parentCode).toBe('zsubeb');
    expect(DEMO_OVERSIGHT_USERS.map((u) => u.agency)).toContain('Federal MoE');
    expect(DEMO_OVERSIGHT_USERS.map((u) => u.agency)).toContain('State MoE');
    expect(DEMO_OVERSIGHT_USERS.map((u) => u.agency)).toContain('UBEC');
    expect(DEMO_OVERSIGHT_USERS.map((u) => u.agency)).toContain('ZSUBEB');
  });
});
