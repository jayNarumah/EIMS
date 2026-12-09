import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PermissionKeys,
  grantAllows,
  hasPermissionGrant,
  resolveAccessibleScopeIds,
  type GrantTuple,
} from './index.js';

test('grantAllows keeps permission bound to its own scope', () => {
  const grants: GrantTuple[] = [
    {
      permission: PermissionKeys.ATTENDANCE_EXCEPTIONS_REVIEW,
      scopeType: 'branch',
      scopeId: 'branch-abuja',
    },
    {
      permission: PermissionKeys.ATTENDANCE_SELF_CHECKIN,
      scopeType: 'branch',
      scopeId: 'branch-kano',
    },
  ];

  assert.equal(
    grantAllows(grants, PermissionKeys.ATTENDANCE_EXCEPTIONS_REVIEW, 'branch', 'branch-abuja'),
    true,
  );
  assert.equal(
    grantAllows(grants, PermissionKeys.ATTENDANCE_EXCEPTIONS_REVIEW, 'branch', 'branch-kano'),
    false,
  );
});

test('grantAllows rejects expired grants', () => {
  const grants: GrantTuple[] = [
    {
      permission: PermissionKeys.PLATFORM_TENANTS_VIEW,
      scopeType: 'institution',
      scopeId: null,
      validTo: '2020-01-01T00:00:00.000Z',
    },
  ];
  assert.equal(
    grantAllows(grants, PermissionKeys.PLATFORM_TENANTS_VIEW, 'institution', null),
    false,
  );
});

test('grantAllows accepts institution-wide grant for any resource scope', () => {
  const grants: GrantTuple[] = [
    {
      permission: PermissionKeys.PLATFORM_TENANTS_LIFECYCLE,
      scopeType: 'institution',
      scopeId: null,
    },
  ];
  assert.equal(
    grantAllows(grants, PermissionKeys.PLATFORM_TENANTS_LIFECYCLE, 'branch', 'branch-1'),
    true,
  );
});

test('hasPermissionGrant ignores scope shape', () => {
  const grants: GrantTuple[] = [
    {
      permission: PermissionKeys.ACADEMICS_CLASSES_VIEW,
      scopeType: 'branch',
      scopeId: 'branch-a',
    },
  ];
  assert.equal(hasPermissionGrant(grants, PermissionKeys.ACADEMICS_CLASSES_VIEW), true);
  assert.equal(hasPermissionGrant(grants, PermissionKeys.ACADEMICS_CLASSES_MANAGE), false);
});

test('resolveAccessibleScopeIds returns all for institution grants', () => {
  const grants: GrantTuple[] = [
    {
      permission: PermissionKeys.ACADEMICS_CLASSES_VIEW,
      scopeType: 'institution',
      scopeId: null,
    },
  ];
  assert.equal(
    resolveAccessibleScopeIds(grants, PermissionKeys.ACADEMICS_CLASSES_VIEW, 'branch'),
    'all',
  );
});

test('resolveAccessibleScopeIds lists branch ids for branch-scoped grants', () => {
  const grants: GrantTuple[] = [
    {
      permission: PermissionKeys.ACADEMICS_CLASSES_VIEW,
      scopeType: 'branch',
      scopeId: 'branch-a',
    },
    {
      permission: PermissionKeys.ACADEMICS_CLASSES_VIEW,
      scopeType: 'branch',
      scopeId: 'branch-b',
    },
  ];
  const ids = resolveAccessibleScopeIds(grants, PermissionKeys.ACADEMICS_CLASSES_VIEW, 'branch');
  assert.notEqual(ids, 'all');
  assert.deepEqual([...ids].sort(), ['branch-a', 'branch-b']);
});
