import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { HrService } from './hr.service';

const BRANCH_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const BRANCH_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const VACANCY_B = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const APPLICATION_B = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

function branchGrant(permission: string, scopeId: string): GrantTuple {
  return { permission, scopeType: 'branch', scopeId };
}

describe('HrService recruitment branch isolation', () => {
  const entitlements = {
    assertModuleEnabled: jest.fn().mockResolvedValue(undefined),
    assertWithinLimit: jest.fn().mockResolvedValue(undefined),
  };
  const tenantRuntime = { getDataSource: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new HrService(tenantRuntime as never, entitlements as never, audit as never);

  beforeEach(() => {
    jest.clearAllMocks();
    entitlements.assertModuleEnabled.mockResolvedValue(undefined);
    entitlements.assertWithinLimit.mockResolvedValue(undefined);
    audit.record.mockResolvedValue(undefined);
  });

  describe('listVacancies', () => {
    it('denies listing without any recruitment view grant', async () => {
      await expect(service.listVacancies('t1', [])).rejects.toBeInstanceOf(ForbiddenException);
      expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
    });

    it('denies an explicit branch filter outside the granted branches', async () => {
      const grants = [branchGrant(PermissionKeys.HR_RECRUITMENT_VIEW, BRANCH_A)];
      await expect(service.listVacancies('t1', grants, BRANCH_B)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
    });

    it('restricts the SQL to the granted branches (plus institution-wide postings)', async () => {
      const grants = [branchGrant(PermissionKeys.HR_RECRUITMENT_VIEW, BRANCH_A)];
      const query = jest.fn().mockResolvedValue([]);
      tenantRuntime.getDataSource.mockResolvedValue({ query });
      await service.listVacancies('t1', grants);
      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('branch_id = ANY');
      expect(params[0]).toEqual([BRANCH_A]);
      expect(params).not.toContain(BRANCH_B);
    });

    it('returns nothing when the grant is not branch-scoped to any branch', async () => {
      const grants: GrantTuple[] = [
        {
          permission: PermissionKeys.HR_RECRUITMENT_VIEW,
          scopeType: 'class',
          scopeId: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        },
      ];
      await expect(service.listVacancies('t1', grants)).resolves.toEqual([]);
      expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
    });

    it('does not restrict the query for institution-wide grants', async () => {
      const grants: GrantTuple[] = [
        { permission: PermissionKeys.HR_RECRUITMENT_VIEW, scopeType: 'institution', scopeId: null },
      ];
      const query = jest.fn().mockResolvedValue([]);
      tenantRuntime.getDataSource.mockResolvedValue({ query });
      await service.listVacancies('t1', grants);
      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).not.toContain('ANY(');
      expect(params).toEqual([]);
    });
  });

  describe('createVacancy', () => {
    it('denies creating a vacancy for a branch outside the grant', async () => {
      const grants = [branchGrant(PermissionKeys.HR_RECRUITMENT_MANAGE, BRANCH_A)];
      await expect(
        service.createVacancy('t1', 'actor', grants, { branchId: BRANCH_B, title: 'Maths Teacher' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('denies an institution-wide vacancy to a branch-scoped manager', async () => {
      const grants = [branchGrant(PermissionKeys.HR_RECRUITMENT_MANAGE, BRANCH_A)];
      await expect(
        service.createVacancy('t1', 'actor', grants, { title: 'Bursar' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
    });

    it('does not accept a view-only grant as manage permission', async () => {
      const grants = [branchGrant(PermissionKeys.HR_RECRUITMENT_VIEW, BRANCH_A)];
      await expect(
        service.createVacancy('t1', 'actor', grants, { branchId: BRANCH_A, title: 'Maths Teacher' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows creation inside the granted branch and audits it', async () => {
      const grants = [branchGrant(PermissionKeys.HR_RECRUITMENT_MANAGE, BRANCH_A)];
      const query = jest.fn().mockResolvedValue([
        {
          id: VACANCY_B,
          branch_id: BRANCH_A,
          title: 'Maths Teacher',
          description: null,
          status: 'open',
          created_at: new Date('2026-01-01T00:00:00Z'),
        },
      ]);
      tenantRuntime.getDataSource.mockResolvedValue({ query });
      const result = await service.createVacancy('t1', 'actor', grants, {
        branchId: BRANCH_A,
        title: 'Maths Teacher',
      });
      expect(result.branchId).toBe(BRANCH_A);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'hr.vacancy.create', tenantId: 't1' }),
      );
    });
  });

  describe('hireApplication', () => {
    const hireInput = {
      applicationId: APPLICATION_B,
      password: 'ChangeMeNow!1',
    };

    function mockApplication(branchId: string | null) {
      const query = jest.fn().mockResolvedValueOnce([
        {
          id: APPLICATION_B,
          full_name: 'Aisha Bello',
          email: 'aisha@example.com',
          status: 'new',
          vacancy_id: VACANCY_B,
          branch_id: branchId,
        },
      ]);
      tenantRuntime.getDataSource.mockResolvedValue({
        query,
        createQueryRunner: jest.fn(),
      });
      return query;
    }

    it('denies hiring an applicant of another branch vacancy', async () => {
      const grants = [
        branchGrant(PermissionKeys.HR_RECRUITMENT_MANAGE, BRANCH_A),
        branchGrant(PermissionKeys.HR_STAFF_MANAGE, BRANCH_A),
      ];
      const query = mockApplication(BRANCH_B);
      await expect(service.hireApplication('t1', 'actor', grants, hireInput)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(query).toHaveBeenCalledTimes(1);
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('denies redirecting a foreign-branch applicant into a granted branch', async () => {
      const grants = [
        branchGrant(PermissionKeys.HR_RECRUITMENT_MANAGE, BRANCH_A),
        branchGrant(PermissionKeys.HR_STAFF_MANAGE, BRANCH_A),
      ];
      const query = mockApplication(BRANCH_B);
      await expect(
        service.hireApplication('t1', 'actor', grants, { ...hireInput, homeBranchId: BRANCH_A }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(query).toHaveBeenCalledTimes(1);
    });

    it('denies hiring into another branch even when the vacancy is in a granted branch', async () => {
      const grants = [
        branchGrant(PermissionKeys.HR_RECRUITMENT_MANAGE, BRANCH_A),
        branchGrant(PermissionKeys.HR_STAFF_MANAGE, BRANCH_A),
      ];
      const query = mockApplication(BRANCH_A);
      await expect(
        service.hireApplication('t1', 'actor', grants, { ...hireInput, homeBranchId: BRANCH_B }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(query).toHaveBeenCalledTimes(1);
    });

    it('denies hiring against an institution-wide vacancy with only a branch grant', async () => {
      const grants = [
        branchGrant(PermissionKeys.HR_RECRUITMENT_MANAGE, BRANCH_A),
        branchGrant(PermissionKeys.HR_STAFF_MANAGE, BRANCH_A),
      ];
      const query = mockApplication(null);
      await expect(service.hireApplication('t1', 'actor', grants, hireInput)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(query).toHaveBeenCalledTimes(1);
    });
  });
});
