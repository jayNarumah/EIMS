import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { ReportingService } from './reporting.service';

jest.mock('./report-pdf', () => ({
  reportToPdf: jest.fn().mockResolvedValue(Buffer.from('pdf')),
}));

/**
 * GEO-05: federal/state membership trees must not leak sibling jurisdiction tenants.
 */
describe('GEO-05 oversight tree isolation', () => {
  it('runOversightReport stays empty when actor has no membership (no all-tenant fallback)', async () => {
    const entitlements = { assertModuleEnabled: jest.fn() };
    const tenantRuntime = { getDataSource: jest.fn() };
    const controlDb = {
      getDataSource: jest.fn().mockResolvedValue({
        query: jest
          .fn()
          // listOversightOrganisationsForActor → empty membership
          .mockResolvedValueOnce([])
          // collectOversightSnapshots org tree → empty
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
        scopeId: 'NG-ZA',
      },
    ];
    const result = await service.runOversightReport(
      grants,
      'government.jurisdiction.enrollment',
      { format: 'json' },
      'government',
      'actor-zamfara',
    );
    expect('totals' in result).toBe(true);
    if ('totals' in result) {
      expect(result.totals.scopedTenants ?? result.rows.length).toBe(0);
      expect(result.rows).toEqual([]);
    }
    expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
  });
});
