import { shouldRunDemoSeed } from './seed-gate';
import { DEMO_OVERSIGHT_ORGS, DEMO_TENANT } from './demo-fixture';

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
  it('uses realistic alhikmah / oversight codes', () => {
    expect(DEMO_TENANT.slug).toBe('alhikmah');
    expect(DEMO_OVERSIGHT_ORGS.map((o) => o.code)).toEqual(['kd-subeb', 'educate-north']);
    expect(DEMO_OVERSIGHT_ORGS[0].name).toContain('Kaduna');
  });
});
