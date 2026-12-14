import { HttpException, HttpStatus, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Redis-backed sliding window when REDIS_HOST is set; process-local fallback otherwise.
 */
@Injectable()
export class RateLimitService implements OnModuleDestroy {
  private readonly logger = new Logger(RateLimitService.name);
  private readonly buckets = new Map<string, Bucket>();
  private readonly redis: Redis | null;

  constructor() {
    const host = (process.env.REDIS_HOST ?? '').trim();
    if (!host) {
      this.redis = null;
      return;
    }
    this.redis = new Redis({
      host,
      port: Number(process.env.REDIS_PORT ?? 6379),
      password: (process.env.REDIS_PASSWORD ?? '').trim() || undefined,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    void this.redis.connect().catch((error) => {
      this.logger.warn(
        `Redis rate-limit unavailable (${error instanceof Error ? error.message : String(error)}); using in-process fallback`,
      );
    });
  }

  async onModuleDestroy() {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
    }
  }

  async assertWithinLimit(key: string, limit: number, windowMs = 60_000): Promise<void> {
    if (this.redis?.status === 'ready') {
      try {
        await this.assertRedis(key, limit, windowMs);
        return;
      } catch (error) {
        if (error instanceof HttpException) {
          throw error;
        }
        this.logger.warn(
          `Redis rate-limit error (${error instanceof Error ? error.message : String(error)}); falling back`,
        );
      }
    }
    this.assertLocal(key, limit, windowMs);
  }

  private async assertRedis(key: string, limit: number, windowMs: number): Promise<void> {
    const redisKey = `pw:ratelimit:${key}`;
    const count = await this.redis!.incr(redisKey);
    if (count === 1) {
      await this.redis!.pexpire(redisKey, windowMs);
    }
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

  private assertLocal(key: string, limit: number, windowMs: number): void {
    const now = Date.now();
    const current = this.buckets.get(key);
    if (!current || current.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }
    current.count += 1;
    if (current.count > limit) {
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
