import { ForbiddenException } from '@nestjs/common';
import { EntitlementService } from './entitlement.service';

describe('EntitlementService', () => {
  const query = jest.fn();
  const service = new EntitlementService({
    getDataSource: async () => ({ query }),
  } as never);

  beforeEach(() => {
    query.mockReset();
  });

  it('resolves modules and limits from plan entitlements', async () => {
    query
      .mockResolvedValueOnce([{ id: 't1', plan_code: 'starter' }])
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([
        { feature_key: 'modules.core', limit_value: null },
        { feature_key: 'limits.branches', limit_value: 1 },
      ]);

    const result = await service.resolve('t1');
    expect(result.planCode).toBe('starter');
    expect(result.modules['modules.core']).toBe(true);
    expect(result.limits['limits.branches']).toBe(1);
  });

  it('rejects when limit would be exceeded', async () => {
    query
      .mockResolvedValueOnce([{ id: 't1', plan_code: 'starter' }])
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([{ feature_key: 'limits.branches', limit_value: 1 }]);

    await expect(service.assertWithinLimit('t1', 'limits.branches', 1, 1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('blocks modules when subscription is suspended', async () => {
    query
      .mockResolvedValueOnce([{ id: 't1', plan_code: 'starter' }])
      .mockResolvedValueOnce([{ status: 'suspended' }])
      .mockResolvedValueOnce([{ feature_key: 'modules.core', limit_value: null }]);

    await expect(service.assertModuleEnabled('t1', 'modules.core')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});

