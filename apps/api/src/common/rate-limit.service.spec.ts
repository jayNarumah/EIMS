import { HttpException } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { RateLimitService } from './rate-limit.service';

describe('RateLimitService', () => {
  const previousHost = process.env.REDIS_HOST;
  let redis: RedisService;

  beforeEach(async () => {
    delete process.env.REDIS_HOST;
    redis = new RedisService();
    await redis.onModuleInit();
  });

  afterEach(async () => {
    await redis.onModuleDestroy();
    if (previousHost === undefined) {
      delete process.env.REDIS_HOST;
    } else {
      process.env.REDIS_HOST = previousHost;
    }
  });

  it('allows traffic under the limit and blocks after (in-process)', async () => {
    const service = new RateLimitService(redis);
    await service.assertWithinLimit('k1', 2);
    await service.assertWithinLimit('k1', 2);
    await expect(service.assertWithinLimit('k1', 2)).rejects.toBeInstanceOf(HttpException);
  });
});
