import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

/**
 * Redis-backed counter when Redis is ready; process-local fallback via RedisService memory.
 */
@Injectable()
export class RateLimitService {
  constructor(private readonly redis: RedisService) {}

  async assertWithinLimit(key: string, limit: number, windowMs = 60_000): Promise<void> {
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
