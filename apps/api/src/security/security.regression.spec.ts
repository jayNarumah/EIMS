import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { secureEquals, isDevRuntime } from '../common/secure-compare';
import { OfflineSyncService } from '../offline/offline-sync.service';
import { OperationsService } from '../reporting/operations.service';
import { ReportingService } from '../reporting/reporting.service';
import { DomainGatesService } from './domain-gates.service';

jest.mock('../reporting/payslip-pdf', () => ({
  payslipToPdf: jest.fn().mockResolvedValue(Buffer.from('pdf')),
}));
jest.mock('../reporting/report-pdf', () => ({
  reportToPdf: jest.fn().mockResolvedValue(Buffer.from('pdf')),
}));

describe('Security regression suite', () => {
  describe('secureEquals / dev gates', () => {
    it('rejects mismatched worker secrets in constant-time compare', () => {
      expect(secureEquals('abc', 'abd')).toBe(false);
      expect(secureEquals(undefined, 'secret')).toBe(false);
      expect(secureEquals('secret', 'secret')).toBe(true);
    });

    it('treats test runtime as local-dev capable', () => {
      expect(isDevRuntime()).toBe(true);
    });
  });

  describe('oversight tenant scoping (INV-13)', () => {
    it('returns empty when oversight orgs have no tenant scopes', async () => {
      const entitlements = { assertModuleEnabled: jest.fn() };
      const tenantRuntime = { getDataSource: jest.fn() };
      const controlDb = {
        getDataSource: jest.fn().mockResolvedValue({
          query: jest
            .fn()
            .mockResolvedValueOnce([{ id: 'org-1', jurisdiction_code: 'NG-KD', programme_code: null }])
            .mockResolvedValueOnce([]),
        }),
      };
      const audit = { record: jest.fn() };
      const service = new ReportingService(
        tenantRuntime as never,
        controlDb as never,
        entitlements as never,
        audit as never,
      );
      const grants: GrantTuple[] = [
        {
          permission: PermissionKeys.OVERSIGHT_REPORTS_VIEW,
          scopeType: 'jurisdiction',
          scopeId: 'NG-KD',
        },
      ];
      const result = await service.runOversightReport(
        grants,
        'government.jurisdiction.enrollment',
        { format: 'json' },
        'government',
        'actor-1',
      );
      expect('totals' in result).toBe(true);
      if ('totals' in result) {
        expect(result.totals.activeStudents ?? 0).toBe(0);
        expect(result.totals.scopedTenants ?? 0).toBe(0);
        expect(result.rows).toEqual([]);
      }
      expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
    });
  });

  describe('report export and drill-down (INV-14)', () => {
    const entitlements = { assertModuleEnabled: jest.fn().mockResolvedValue(undefined) };
    const tenantRuntime = { getDataSource: jest.fn() };
    const controlDb = { getDataSource: jest.fn() };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new ReportingService(
      tenantRuntime as never,
      controlDb as never,
      entitlements as never,
      audit as never,
    );

    beforeEach(() => jest.clearAllMocks());

    it('denies CSV export without reports.export', async () => {
      const grants: GrantTuple[] = [
        {
          permission: PermissionKeys.REPORTS_RUN,
          scopeType: 'institution',
          scopeId: null,
        },
      ];
      tenantRuntime.getDataSource.mockResolvedValue({
        query: jest
          .fn()
          .mockResolvedValueOnce([{ status: 'active', count: '1' }])
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([{ count: '0' }]),
      });
      await expect(
        service.runSchoolReport(
          't1',
          grants,
          'school.students.summary',
          { format: 'csv' },
          'actor',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('denies drill-down into branches outside grant scope', async () => {
      const allowed = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
      const denied = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
      const grants: GrantTuple[] = [
        {
          permission: PermissionKeys.REPORTS_RUN,
          scopeType: 'branch',
          scopeId: allowed,
        },
      ];
      tenantRuntime.getDataSource.mockResolvedValue({
        query: jest
          .fn()
          // byStatus, byGender, byDisability, byBranch, openAdmissions
          .mockResolvedValueOnce([{ status: 'active', count: '1' }])
          .mockResolvedValueOnce([{ gender: 'female', count: '1' }])
          .mockResolvedValueOnce([{ disability_category: 'none', count: '0' }])
          .mockResolvedValueOnce([{ branch_id: allowed, branch_name: 'A', count: '1' }])
          .mockResolvedValueOnce([{ count: '0' }]),
      });
      await expect(
        service.runSchoolReport(
          't1',
          grants,
          'school.students.summary',
          { format: 'json', drilldownKey: denied },
          'actor',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('denies fee revenue report without fees.invoices.view', async () => {
      const grants: GrantTuple[] = [
        {
          permission: PermissionKeys.REPORTS_RUN,
          scopeType: 'institution',
          scopeId: null,
        },
      ];
      await expect(
        service.runSchoolReport('t1', grants, 'school.revenue.fees', { format: 'json' }, 'actor'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
    });
  });

  describe('fee payment branch integrity (INV-04/11)', () => {
    it('rejects payment when invoice branch differs from request branch', async () => {
      const entitlements = { assertModuleEnabled: jest.fn().mockResolvedValue(undefined) };
      const audit = { record: jest.fn() };
      const query = jest.fn().mockResolvedValueOnce([
        {
          id: 'inv-1',
          branch_id: '11111111-1111-1111-1111-111111111111',
          amount_minor: 1000,
          status: 'open',
        },
      ]);
      const tenantRuntime = { getDataSource: jest.fn().mockResolvedValue({ query }) };
      const service = new OperationsService(
        tenantRuntime as never,
        entitlements as never,
        audit as never,
        {} as never,
      );
      const branchB = '22222222-2222-2222-2222-222222222222';
      const grants: GrantTuple[] = [
        {
          permission: PermissionKeys.FEES_INVOICES_MANAGE,
          scopeType: 'branch',
          scopeId: branchB,
        },
      ];
      await expect(
        service.recordFeePayment('t1', 'actor', grants, {
          invoiceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          branchId: branchB,
          amountMinor: 500,
          currency: 'NGN',
          method: 'cash',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('domain gates (INV-07/10/12)', () => {
    it('denies unbacked payouts', () => {
      const gates = new DomainGatesService({} as never);
      expect(() => gates.denyUnbackedPayout()).toThrow(ForbiddenException);
    });

    it('denies islamiyyah when setting disabled', async () => {
      const entitlements = {
        assertFeatureEnabled: jest.fn().mockRejectedValue(new ForbiddenException('disabled')),
      };
      const gates = new DomainGatesService(entitlements as never);
      await expect(gates.assertIslamiyyahEnabled('t1')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects irreversible finance offline (INV-10)', async () => {
      const entitlements = { assertModuleEnabled: jest.fn().mockResolvedValue(undefined) };
      const query = jest.fn().mockResolvedValue([
        {
          id: 'batch-1',
          status: 'processed',
          accepted_count: 0,
          rejected_count: 1,
          processed_at: new Date(),
        },
      ]);
      const tenantRuntime = { getDataSource: jest.fn().mockResolvedValue({ query }) };
      const audit = { record: jest.fn().mockResolvedValue(undefined) };
      const operations = { recordAttendance: jest.fn() };
      const service = new OfflineSyncService(
        tenantRuntime as never,
        entitlements as never,
        audit as never,
        operations as never,
      );
      const grants: GrantTuple[] = [
        {
          permission: PermissionKeys.OFFLINE_SYNC,
          scopeType: 'institution',
          scopeId: null,
        },
      ];
      const result = await service.sync('t1', 'actor', grants, {
        deviceId: 'device-1',
        records: [
          {
            type: 'note',
            payload: { amountMinor: 500, invoiceId: 'inv-1' },
            clientRecordId: 'c1',
          },
        ],
      });
      expect(result.rejectedCount).toBe(1);
      expect(result.rejected[0].reason).toBe('irreversible_finance_offline_forbidden');
    });
  });

  describe('scheduled report scope (INV-04)', () => {
    it('does not elevate branch-scoped schedules to institution', async () => {
      const entitlements = { assertModuleEnabled: jest.fn().mockResolvedValue(undefined) };
      const branchId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
      const executeQuery = jest
        .fn()
        // due schedules
        .mockResolvedValueOnce([
          {
            id: 'sched-1',
            report_key: 'school.students.summary',
            format: 'csv',
            recipients_json: ['a@b.co'],
            filters_json: {},
            branch_scope_json: [branchId],
          },
        ])
        // studentsSummary queries
        .mockResolvedValueOnce([{ status: 'active', count: '2' }])
        .mockResolvedValueOnce([{ branch_id: branchId, branch_name: 'A', count: '2' }])
        .mockResolvedValueOnce([{ count: '0' }])
        // delivery log + schedule update
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      const tenantRuntime = {
        getDataSource: jest.fn().mockResolvedValue({ query: executeQuery }),
      };
      const controlDb = {
        getDataSource: jest.fn().mockResolvedValue({
          query: jest.fn().mockResolvedValue([{ tenant_id: 't1' }]),
        }),
      };
      const service = new ReportingService(
        tenantRuntime as never,
        controlDb as never,
        entitlements as never,
        { record: jest.fn() } as never,
      );
      const delivered = await service.runDueSchedules(5);
      expect(delivered).toBe(1);
      const studentSql = String(executeQuery.mock.calls[1][0]);
      expect(studentSql).toContain('home_branch_id = ANY');
      expect(executeQuery.mock.calls[1][1][0]).toEqual([branchId]);
    });
  });
});
