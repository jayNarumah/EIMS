import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { HrService } from './hr.service';

describe('HrService branch isolation', () => {
  const entitlements = {
    assertModuleEnabled: jest.fn().mockResolvedValue(undefined),
    assertWithinLimit: jest.fn().mockResolvedValue(undefined),
  };
  const tenantRuntime = { getDataSource: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new HrService(tenantRuntime as never, entitlements as never, audit as never);

  beforeEach(() => jest.clearAllMocks());

  it('denies staff create for ungranted home branch', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.HR_STAFF_MANAGE,
        scopeType: 'branch',
        scopeId: '11111111-1111-1111-1111-111111111111',
      },
    ];
    await expect(
      service.createStaff('t1', 'actor', grants, {
        email: 'teacher@example.com',
        displayName: 'Teacher One',
        password: 'ChangeMeNow!',
        gender: 'unspecified',
        staffCategory: 'teaching',
        hasDisability: false,
        homeBranchId: '22222222-2222-2222-2222-222222222222',
        roleAssignments: [],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
  });

  it('filters staff list by granted branches', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.HR_STAFF_VIEW,
        scopeType: 'branch',
        scopeId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      },
    ];
    const query = jest.fn().mockResolvedValue([]);
    tenantRuntime.getDataSource.mockResolvedValue({ query });
    await service.listStaff('t1', grants);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('home_branch_id = ANY');
    expect(params[0]).toEqual(['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa']);
  });

  it('blocks privilege escalation when assigning a richer role', async () => {
    const branchId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const staffId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.HR_ROLES_ASSIGN,
        scopeType: 'branch',
        scopeId: branchId,
      },
      {
        permission: PermissionKeys.HR_STAFF_VIEW,
        scopeType: 'branch',
        scopeId: branchId,
      },
    ];
    const query = jest
      .fn()
      // assertCanViewStaff
      .mockResolvedValueOnce([{ id: staffId, home_branch_id: branchId }])
      // transaction connect/start are on queryRunner — mock DataSource shape
      ;
    const queryRunner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      query: jest
        .fn()
        // branch exists
        .mockResolvedValueOnce([{ id: branchId }])
        // role lookup
        .mockResolvedValueOnce([{ id: 'role-1', code: 'school_super_admin', name: 'Super' }])
        // role permissions (includes one assigner lacks)
        .mockResolvedValueOnce([{ code: PermissionKeys.REPORTS_EXPORT }]),
    };
    tenantRuntime.getDataSource.mockResolvedValue({
      query,
      createQueryRunner: () => queryRunner,
    });

    await expect(
      service.assignRole('t1', 'actor', grants, staffId, {
        roleCode: 'school_super_admin',
        scopeType: 'branch',
        scopeId: branchId,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(queryRunner.rollbackTransaction).toHaveBeenCalled();
  });
});

