import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { reportToCsv } from './report-csv';
import { ReportingService } from './reporting.service';

describe('ReportingService access and totals', () => {
  const entitlements = {
    assertModuleEnabled: jest.fn().mockResolvedValue(undefined),
  };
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

  it('denies school report without permission', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.STUDENTS_RECORDS_VIEW,
        scopeType: 'institution',
        scopeId: null,
      },
    ];
    await expect(
      service.runSchoolReport('t1', grants, 'school.students.summary', { format: 'json' }, 'actor'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('scopes student summary to granted branches and validates totals', async () => {
    const branchId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.REPORTS_RUN,
        scopeType: 'branch',
        scopeId: branchId,
      },
    ];
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ status: 'active', count: '3' }])
      .mockResolvedValueOnce([{ branch_id: branchId, branch_name: 'Main', count: '3' }])
      .mockResolvedValueOnce([{ count: '1' }]);
    tenantRuntime.getDataSource.mockResolvedValue({ query });

    const result = await service.runSchoolReport(
      't1',
      grants,
      'school.students.summary',
      { format: 'json' },
      'actor',
    );
    expect('totals' in result).toBe(true);
    if (!('totals' in result)) {
      return;
    }
    expect(result.totals.students).toBe(3);
    expect(result.validated.totalsMatchRows).toBe(true);
    expect(query.mock.calls[0][0]).toContain('home_branch_id = ANY');
    expect(audit.record).toHaveBeenCalled();
  });

  it('denies landlord export without export permission', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.PLATFORM_REPORTS_VIEW,
        scopeType: 'institution',
        scopeId: null,
      },
    ];
    controlDb.getDataSource.mockResolvedValue({
      query: jest
        .fn()
        .mockResolvedValueOnce([{ status: 'active', count: '2' }])
        .mockResolvedValueOnce([{ plan_code: 'starter', count: '2' }])
        .mockResolvedValueOnce([{ total: '1', verified: '1' }]),
    });
    await expect(
      service.runLandlordReport(grants, 'landlord.tenants.overview', { format: 'csv' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('builds csv with totals and series', () => {
    const csv = reportToCsv({
      key: 'school.students.summary',
      title: 'Student summary',
      generatedAt: '2026-12-09T12:00:00.000Z',
      filters: {},
      totals: { students: 2 },
      series: [{ key: 'active', label: 'active', value: 2 }],
      comparison: null,
      rows: [{ branchName: 'Main', students: 2 }],
      drilldown: null,
      validated: { rowCount: 1, totalsMatchRows: true },
    });
    expect(csv).toContain('students,2');
    expect(csv).toContain('active,active,2');
    expect(csv).toContain('branchName,students');
  });
});
