import { TenantConnectionRegistry } from './tenant-connection.registry';

describe('TenantConnectionRegistry', () => {
  it('returns undefined for unknown tenants (fail closed)', () => {
    const registry = new TenantConnectionRegistry();
    expect(registry.getIfPresent('missing')).toBeUndefined();
    expect(registry.has('missing')).toBe(false);
  });
});
