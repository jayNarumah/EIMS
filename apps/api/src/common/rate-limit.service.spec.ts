import { HttpException } from '@nestjs/common';
import { RateLimitService } from './rate-limit.service';

describe('RateLimitService', () => {
  it('allows traffic under the limit and blocks after', () => {
    const service = new RateLimitService();
    service.assertWithinLimit('k1', 2);
    service.assertWithinLimit('k1', 2);
    expect(() => service.assertWithinLimit('k1', 2)).toThrow(HttpException);
  });
});
