import { HttpException } from '@nestjs/common';
import { RateLimitService } from './rate-limit.service';

describe('RateLimitService', () => {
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

  it('allows traffic under the limit and blocks after (in-process)', async () => {
    const service = new RateLimitService();
    await service.assertWithinLimit('k1', 2);
    await service.assertWithinLimit('k1', 2);
    await expect(service.assertWithinLimit('k1', 2)).rejects.toBeInstanceOf(HttpException);
    await service.onModuleDestroy();
  });
});
