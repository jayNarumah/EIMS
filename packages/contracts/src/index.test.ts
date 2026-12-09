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
    }),
  );
});
