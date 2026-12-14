import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateTenantRequestSchema, MoneySchema } from './index.js';

test('MoneySchema accepts integer minor units', () => {
  const parsed = MoneySchema.parse({ amountMinor: 150000, currency: 'NGN' });
  assert.equal(parsed.amountMinor, 150000);
});

test('CreateTenantRequestSchema rejects invalid slug', () => {
  assert.throws(() =>
    CreateTenantRequestSchema.parse({
      slug: 'Bad Slug',
      displayName: 'Test School',
      primaryHostname: 'test.school.plentywise.local',
      adminEmail: 'admin@test.school.local',
      adminDisplayName: 'Admin',
      adminPassword: 'ChangeMeNow!',
    }),
  );
});

test('CreateTenantRequestSchema requires admin credentials', () => {
  assert.throws(() =>
    CreateTenantRequestSchema.parse({
      slug: 'alhikmah',
      displayName: 'Al-Hikmah College',
    }),
  );
});

test('CreateTenantRequestSchema allows omitting primaryHostname for auto subdomain', () => {
  const parsed = CreateTenantRequestSchema.parse({
    slug: 'alhikmah',
    displayName: 'Al-Hikmah College',
    adminEmail: 'admin@alhikmah.school.local',
    adminDisplayName: 'School Administrator',
    adminPassword: 'ChangeMeNow!',
  });
  assert.equal(parsed.primaryHostname, undefined);
  assert.equal(parsed.planCode, 'starter');
  assert.equal(parsed.schoolType, 'government');
  assert.equal(parsed.adminEmail, 'admin@alhikmah.school.local');
});

test('CreateTenantRequestSchema accepts private school type', () => {
  const parsed = CreateTenantRequestSchema.parse({
    slug: 'sunrise-academy',
    displayName: 'Sunrise Academy',
    schoolType: 'private',
    adminEmail: 'admin@sunrise.school.local',
    adminDisplayName: 'Principal',
    adminPassword: 'ChangeMeNow!',
  });
  assert.equal(parsed.schoolType, 'private');
});
