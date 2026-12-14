import { CacheKeys, CacheService } from './cache.service';
import { RedisService } from './redis.service';

describe('CacheService', () => {
  const previousHost = process.env.REDIS_HOST;

  beforeEach(() => {
    delete process.env.REDIS_HOST;
  });

  afterEach(() => {
    if (previousHost === undefined) {
      delete process.env.REDIS_HOST;
    } else {
      process.env.REDIS_HOST = previousHost;
    }
  });

  it('getOrSet caches values in memory fallback', async () => {
    const redis = new RedisService();
    await redis.onModuleInit();
    const cache = new CacheService(redis);
    let loads = 0;
    const first = await cache.getOrSet(CacheKeys.entitlements('t1'), 5_000, async () => {
      loads += 1;
      return { ok: true };
    });
    const second = await cache.getOrSet(CacheKeys.entitlements('t1'), 5_000, async () => {
      loads += 1;
      return { ok: false };
    });
    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true });
    expect(loads).toBe(1);
    await redis.onModuleDestroy();
  });

  it('invalidateTenant clears host and entitlement keys', async () => {
    const redis = new RedisService();
    await redis.onModuleInit();
    const cache = new CacheService(redis);
    await cache.setJson(CacheKeys.host('school.local'), { tenantId: 't1' }, 5_000);
    await cache.rememberHost('t1', 'school.local');
    await cache.setJson(CacheKeys.entitlements('t1'), { plan: 'starter' }, 5_000);
    await cache.invalidateTenant('t1');
    expect(await cache.getJson(CacheKeys.host('school.local'))).toBeNull();
    expect(await cache.getJson(CacheKeys.entitlements('t1'))).toBeNull();
    await redis.onModuleDestroy();
  });
});
