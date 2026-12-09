import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { FamilyService } from './family.service';

describe('FamilyService security', () => {
  it('does not overwrite password when re-granting an existing guardian', async () => {
    const entitlements = { assertModuleEnabled: jest.fn().mockResolvedValue(undefined) };
    const familyAuth = {
      hashPasswordForStore: jest.fn().mockReturnValue('hashed-new'),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const branchId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const studentId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const existingUserId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

    const runnerQuery = jest
      .fn()
      // existing family user
      .mockResolvedValueOnce([{ id: existingUserId }])
      // update without password
      .mockResolvedValueOnce([])
      // guardians
      .mockResolvedValueOnce([])
      // link upsert
      .mockResolvedValueOnce([]);

    const queryRunner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      query: runnerQuery,
    };

    const tenantRuntime = {
      getDataSource: jest.fn().mockResolvedValue({
        query: jest.fn().mockResolvedValue([
          { id: studentId, home_branch_id: branchId, status: 'active' },
        ]),
        createQueryRunner: () => queryRunner,
      }),
    };

    const service = new FamilyService(
      tenantRuntime as never,
      entitlements as never,
      familyAuth as never,
      audit as never,
    );

    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.FAMILY_ACCESS_GRANT,
        scopeType: 'branch',
        scopeId: branchId,
      },
    ];

    const result = await service.grantAccess('t1', 'actor', grants, {
      studentId,
      email: 'parent@example.com',
      displayName: 'Parent',
      password: 'ShouldNotApply1!',
      relationship: 'mother',
    });

    expect(result.familyUserId).toBe(existingUserId);
    const updateSql = String(runnerQuery.mock.calls[1][0]);
    expect(updateSql).toContain('UPDATE family_users');
    expect(updateSql).not.toContain('password_hash');
    expect(familyAuth.hashPasswordForStore).not.toHaveBeenCalled();
  });
});
