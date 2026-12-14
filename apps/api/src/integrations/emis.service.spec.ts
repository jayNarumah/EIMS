import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { EmisService } from './emis.service';

describe('EmisService (INTG-01)', () => {
  const entitlements = { assertModuleEnabled: jest.fn().mockResolvedValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const tenantRuntime = { getDataSource: jest.fn() };
  const service = new EmisService(tenantRuntime as never, entitlements as never, audit as never);

  beforeEach(() => jest.clearAllMocks());

  it('denies without integrations.emis.export', async () => {
    await expect(service.exportAggregates('t1', 'actor', [], 'json')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('fails honestly when EMIS is disabled', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.INTEGRATIONS_EMIS_EXPORT,
        scopeType: 'institution',
        scopeId: null,
      },
    ];
    tenantRuntime.getDataSource.mockResolvedValue({
      query: jest.fn().mockResolvedValueOnce([{ value_json: false }]),
    });
    await expect(service.exportAggregates('t1', 'actor', grants, 'json')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('returns aggregate-only payload when enabled', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.INTEGRATIONS_EMIS_EXPORT,
        scopeType: 'institution',
        scopeId: null,
      },
    ];
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ value_json: true }])
      .mockResolvedValueOnce([{ value_json: '"csv_local"' }])
      .mockResolvedValueOnce([{ count: 12 }])
      .mockResolvedValueOnce([{ count: 4 }])
      .mockResolvedValueOnce([{ check_ins: 20, check_outs: 18 }])
      .mockResolvedValueOnce([{ invoiced_minor: 1000, collected_minor: 400 }]);
    tenantRuntime.getDataSource.mockResolvedValue({ query });
    const result = await service.exportAggregates('t1', 'actor', grants, 'json');
    expect(result).toMatchObject({
      aggregates: {
        activeStudents: 12,
        activeStaff: 4,
      },
    });
    expect(JSON.stringify((result as { aggregates: unknown }).aggregates)).not.toMatch(
      /firstName|guardian|admissionNumber/i,
    );
  });
});
