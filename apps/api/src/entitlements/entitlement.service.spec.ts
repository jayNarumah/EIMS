import { ForbiddenException } from '@nestjs/common';
import { PolicyFeatureKeys } from '@plentywise/contracts';
import { CacheService } from '../redis/cache.service';
import { RedisService } from '../redis/redis.service';
import { EntitlementService } from './entitlement.service';

describe('EntitlementService', () => {
  const query = jest.fn();
  const previousHost = process.env.REDIS_HOST;
  let redis: RedisService;
  let service: EntitlementService;

  beforeEach(async () => {
    delete process.env.REDIS_HOST;
    query.mockReset();
    redis = new RedisService();
    await redis.onModuleInit();
    service = new EntitlementService(
      { getDataSource: async () => ({ query }) } as never,
      new CacheService(redis),
    );
  });

  afterEach(async () => {
    await redis.onModuleDestroy();
    if (previousHost === undefined) {
      delete process.env.REDIS_HOST;
    } else {
      process.env.REDIS_HOST = previousHost;
    }
  });

  it('resolves modules and limits from plan entitlements', async () => {
    query
      .mockResolvedValueOnce([{ id: 't1', plan_code: 'starter', school_type: 'private' }])
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([
        { feature_key: 'modules.core', limit_value: null },
        { feature_key: 'limits.branches', limit_value: 1 },
      ]);

    const result = await service.resolve('t1');
    expect(result.planCode).toBe('starter');
    expect(result.schoolType).toBe('private');
    expect(result.modules['modules.core']).toBe(true);
    expect(result.limits['limits.branches']).toBe(1);
  });

  it('hides Islamiyyah for government schools even when the plan includes it', async () => {
    query
      .mockResolvedValueOnce([{ id: 't1', plan_code: 'starter', school_type: 'government' }])
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([
        { feature_key: 'modules.core', limit_value: null },
        { feature_key: 'modules.islamiyyah', limit_value: null },
      ]);

    const result = await service.resolve('t1');
    expect(result.modules['modules.islamiyyah']).toBe(false);
    expect(result.features[PolicyFeatureKeys.islamiyyah]).toBe(false);
  });

  it('keeps Islamiyyah for faith-based schools when the plan includes it', async () => {
    query
      .mockResolvedValueOnce([{ id: 't1', plan_code: 'starter', school_type: 'faith_based' }])
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([
        { feature_key: 'modules.core', limit_value: null },
        { feature_key: 'modules.islamiyyah', limit_value: null },
      ]);

    const result = await service.resolve('t1');
    expect(result.modules['modules.islamiyyah']).toBe(true);
    expect(result.features[PolicyFeatureKeys.islamiyyah]).toBe(true);
  });

  it('rejects when limit would be exceeded', async () => {
    query
      .mockResolvedValueOnce([{ id: 't1', plan_code: 'starter', school_type: 'government' }])
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([{ feature_key: 'limits.branches', limit_value: 1 }]);

    await expect(service.assertWithinLimit('t1', 'limits.branches', 1, 1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('blocks modules when subscription is suspended', async () => {
    query
      .mockResolvedValueOnce([{ id: 't1', plan_code: 'starter', school_type: 'government' }])
      .mockResolvedValueOnce([{ status: 'suspended' }])
      .mockResolvedValueOnce([{ feature_key: 'modules.core', limit_value: null }]);

    await expect(service.assertModuleEnabled('t1', 'modules.core')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
