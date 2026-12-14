import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { HrService } from './hr.service';

const BRANCH_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const BRANCH_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const STAFF_B = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const ACTOR = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

function branchGrant(permission: string, scopeId: string): GrantTuple {
  return { permission, scopeType: 'branch', scopeId };
}

describe('HrService exit branch isolation', () => {
  const entitlements = {
    assertModuleEnabled: jest.fn().mockResolvedValue(undefined),
    assertWithinLimit: jest.fn().mockResolvedValue(undefined),
  };
  const tenantRuntime = { getDataSource: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new HrService(tenantRuntime as never, entitlements as never, audit as never);

  const exitInput = { reason: 'End of contract' };

  beforeEach(() => {
    jest.clearAllMocks();
    entitlements.assertModuleEnabled.mockResolvedValue(undefined);
    audit.record.mockResolvedValue(undefined);
  });

  it('denies exitStaff for a staff member homed in another branch', async () => {
    const grants = [
      branchGrant(PermissionKeys.HR_EXIT_MANAGE, BRANCH_A),
      branchGrant(PermissionKeys.HR_STAFF_VIEW, BRANCH_A),
    ];
    const query = jest.fn().mockResolvedValueOnce([{ id: STAFF_B, home_branch_id: BRANCH_B }]);
    tenantRuntime.getDataSource.mockResolvedValue({ query });

    await expect(
      service.exitStaff('t1', ACTOR, grants, STAFF_B, exitInput),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('denies exitStaff when only exit manage is granted for the home branch but view is branch-scoped elsewhere', async () => {
    const grants = [branchGrant(PermissionKeys.HR_EXIT_MANAGE, BRANCH_A)];
    const query = jest.fn().mockResolvedValueOnce([{ id: STAFF_B, home_branch_id: BRANCH_B }]);
    tenantRuntime.getDataSource.mockResolvedValue({ query });

    await expect(
      service.exitStaff('t1', ACTOR, grants, STAFF_B, exitInput),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });
});