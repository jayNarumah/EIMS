import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cacheKey, normalizeHostname, storageKey, type ResolvedTenant } from './index.js';

const tenant: ResolvedTenant = {
  tenantId: '11111111-1111-1111-1111-111111111111',
  slug: 'alhikmah',
  status: 'active',
  primaryHostname: 'alhikmah.school.plentywise.local',
  dbName: 'pw_tenant_alhikmah',
  storagePrefix: 'tenants/alhikmah',
  cachePrefix: 'tenant:alhikmah',
  source: 'verified_domain',
};

test('normalizeHostname strips port and lowercases', () => {
  assert.equal(normalizeHostname('Portal.Example.NG:443'), 'portal.example.ng');
});

test('storage and cache keys stay tenant-bound', () => {
  assert.equal(storageKey(tenant, 'avatars', 'a.png'), 'tenants/alhikmah/avatars/a.png');
  assert.equal(cacheKey(tenant, 'settings', 'branding'), 'tenant:alhikmah:settings:branding');
});
