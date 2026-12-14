import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { StudentsService } from './students.service';

describe('StudentsService branch isolation', () => {
  const entitlements = {
    assertModuleEnabled: jest.fn().mockResolvedValue(undefined),
    assertWithinLimit: jest.fn().mockResolvedValue(undefined),
  };
  const tenantRuntime = { getDataSource: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const gates = {
    assertIslamiyyahEnabled: jest.fn().mockResolvedValue(undefined),
    assertTvetEnabled: jest.fn().mockResolvedValue(undefined),
  };
  const service = new StudentsService(
    tenantRuntime as never,
    entitlements as never,
    audit as never,
    gates as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('denies student create outside granted branch', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.STUDENTS_RECORDS_MANAGE,
        scopeType: 'branch',
        scopeId: '11111111-1111-1111-1111-111111111111',
      },
    ];
    await expect(
      service.createStudent('t1', 'actor', grants, {
        homeBranchId: '22222222-2222-2222-2222-222222222222',
        firstName: 'Ada',
        lastName: 'Lovelace',
        gender: 'female',
        nationality: 'Nigerian',
        hasDisability: false,
        guardian: { fullName: 'Parent One', relationship: 'mother' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
  });

  it('filters student list to granted branches', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.STUDENTS_RECORDS_VIEW,
        scopeType: 'branch',
        scopeId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      },
    ];
    const query = jest.fn().mockResolvedValue([]);
    tenantRuntime.getDataSource.mockResolvedValue({ query });
    await service.listStudents('t1', grants);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('home_branch_id = ANY');
    expect(params[0]).toEqual(['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa']);
  });

  it('denies transfer when destination branch is outside grants', async () => {
    const from = '11111111-1111-1111-1111-111111111111';
    const to = '22222222-2222-2222-2222-222222222222';
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.STUDENTS_RECORDS_MANAGE,
        scopeType: 'branch',
        scopeId: from,
      },
    ];
    const query = jest.fn().mockResolvedValue([{ id: 'stu', home_branch_id: from, status: 'active' }]);
    tenantRuntime.getDataSource.mockResolvedValue({ query });
    await expect(
      service.transferStudent('t1', 'actor', grants, 'stu', {
        toBranchId: to,
        toClassId: '33333333-3333-3333-3333-333333333333',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
