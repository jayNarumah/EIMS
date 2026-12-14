import {
  isPlatformManagedSubdomain,
  isReservedTenantSlug,
  slugFromManagedSubdomain,
  tenantBaseDomain,
  tenantSubdomainHostname,
} from './tenant-base-domain';

describe('tenant base domain helpers', () => {
  const env = { TENANT_BASE_DOMAIN: 'school.plentywise.local' };

  it('defaults to localhost for local subdomain DX', () => {
    expect(tenantBaseDomain({})).toBe('localhost');
    expect(tenantSubdomainHostname('model', {})).toBe('model.localhost');
  });

  it('builds slug subdomains from the configured base', () => {
    expect(tenantBaseDomain(env)).toBe('school.plentywise.local');
    expect(tenantSubdomainHostname('alhikmah', env)).toBe('alhikmah.school.plentywise.local');
  });

  it('detects managed subdomains and extracts slug', () => {
    expect(isPlatformManagedSubdomain('alhikmah.school.plentywise.local', env)).toBe(true);
    expect(isPlatformManagedSubdomain('portal.alhikmah.edu.ng', env)).toBe(false);
    expect(slugFromManagedSubdomain('alhikmah.school.plentywise.local', env)).toBe('alhikmah');
    expect(slugFromManagedSubdomain('a.b.school.plentywise.local', env)).toBeNull();
  });

  it('reserves platform-looking slugs', () => {
    expect(isReservedTenantSlug('landlord')).toBe(true);
    expect(isReservedTenantSlug('alhikmah')).toBe(false);
  });
});
