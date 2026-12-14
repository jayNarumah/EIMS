import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { isDevRuntime } from './secure-compare';
import { RedisService } from '../redis/redis.service';

/**
 * Redis-backed counter when Redis is ready; process-local fallback via RedisService memory.
 * Outside development, auth rate limits fail closed if Redis is not ready (SEC-B12).
 */
@Injectable()
export class RateLimitService {
  constructor(private readonly redis: RedisService) {}

  async assertWithinLimit(key: string, limit: number, windowMs = 60_000): Promise<void> {
    if (!isDevRuntime() && !this.redis.isReady) {
      throw new HttpException(
        {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          error: 'Service Unavailable',
          message: 'Login rate limiting unavailable; try again shortly',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const redisKey = `pw:ratelimit:${key}`;
    const count = await this.redis.incr(redisKey, windowMs);
    if (count > limit) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          message: 'Login rate limit exceeded; try again shortly',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
