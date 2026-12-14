import { CacheService } from '../redis/cache.service';
import { RedisService } from '../redis/redis.service';
import { PlatformBrandingService } from './platform-branding.service';

describe('PlatformBrandingService INV-17', () => {
  const previousHost = process.env.REDIS_HOST;

  afterEach(() => {
    if (previousHost === undefined) {
      delete process.env.REDIS_HOST;
    } else {
      process.env.REDIS_HOST = previousHost;
    }
  });

  it('derives workspace label and agencies from oversight organisations', async () => {
    delete process.env.REDIS_HOST;
    const redis = new RedisService();
    await redis.onModuleInit();
    const query = jest
      .fn()
      .mockResolvedValueOnce([
        {
          id: '1',
          name: 'Kaduna State Ministry of Education',
          jurisdiction_code: 'NG-KD',
          hierarchy_rank: 20,
          org_type: 'government',
        },
      ])
      .mockResolvedValueOnce([
        { name: 'Kaduna State Ministry of Education', hierarchy_rank: 20, email: 'moe@kaduna.edu.ng' },
      ]);
    const controlDb = { getDataSource: jest.fn().mockResolvedValue({ query }) };
    const service = new PlatformBrandingService(controlDb as never, new CacheService(redis));
    const branding = await service.getPublicBranding();
    expect(branding.workspaceLabel).toBe('Kaduna');
    expect(branding.jurisdictionCode).toBe('NG-KD');
    expect(branding.agencies[0]).toEqual({
      agency: 'State MoE',
      email: 'moe@kaduna.edu.ng',
    });
    expect(branding.tagline.toLowerCase()).not.toContain('zamfara');
    await redis.onModuleDestroy();
  });
});
