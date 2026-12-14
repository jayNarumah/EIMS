import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

/**
 * Shared Redis connection for rate limits, cache, and job coordination.
 * Falls back to process memory when REDIS_HOST is unset or Redis is down.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly memory = new Map<string, MemoryEntry>();
  private readonly configured: boolean;

  constructor() {
    const host = (process.env.REDIS_HOST ?? '').trim();
    this.configured = Boolean(host);
    if (!host) {
      return;
    }
    this.client = new Redis({
      host,
      port: Number(process.env.REDIS_PORT ?? 6379),
      password: (process.env.REDIS_PASSWORD ?? '').trim() || undefined,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    this.client.on('error', (error) => {
      this.logger.warn(`Redis error: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  async onModuleInit() {
    if (!this.client) {
      this.logger.log('Redis disabled (REDIS_HOST unset); using in-process fallback');
      return;
    }
    try {
      await this.client.connect();
      this.logger.log(
        `Redis connected (${process.env.REDIS_HOST}:${process.env.REDIS_PORT ?? 6379})`,
      );
    } catch (error) {
      this.logger.warn(
        `Redis unavailable (${error instanceof Error ? error.message : String(error)}); using in-process fallback`,
      );
    }
  }

  async onModuleDestroy() {
    if (!this.client) {
      return;
    }
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }

  /** True when REDIS_HOST is configured (even if currently unreachable). */
  get isConfigured(): boolean {
    return this.configured;
  }

  /** True when a live Redis connection is ready. */
  get isReady(): boolean {
    return this.client?.status === 'ready';
  }

  async ping(): Promise<boolean> {
    if (!this.isReady || !this.client) {
      return false;
    }
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async get(key: string): Promise<string | null> {
    if (this.isReady && this.client) {
      try {
        return await this.client.get(key);
      } catch (error) {
        this.logger.warn(
          `Redis GET failed (${error instanceof Error ? error.message : String(error)}); memory fallback`,
        );
      }
    }
    return this.memoryGet(key);
  }

  async set(key: string, value: string, ttlMs?: number): Promise<void> {
    if (this.isReady && this.client) {
      try {
        if (ttlMs && ttlMs > 0) {
          await this.client.set(key, value, 'PX', ttlMs);
        } else {
          await this.client.set(key, value);
        }
        return;
      } catch (error) {
        this.logger.warn(
          `Redis SET failed (${error instanceof Error ? error.message : String(error)}); memory fallback`,
        );
      }
    }
    this.memorySet(key, value, ttlMs);
  }

  async del(...keys: string[]): Promise<void> {
    if (!keys.length) {
      return;
    }
    if (this.isReady && this.client) {
      try {
        await this.client.del(...keys);
      } catch (error) {
        this.logger.warn(
          `Redis DEL failed (${error instanceof Error ? error.message : String(error)}); memory fallback`,
        );
      }
    }
    for (const key of keys) {
      this.memory.delete(key);
    }
  }

  async sadd(key: string, ...members: string[]): Promise<void> {
    if (!members.length) {
      return;
    }
    if (this.isReady && this.client) {
      try {
        await this.client.sadd(key, ...members);
        return;
      } catch (error) {
        this.logger.warn(
          `Redis SADD failed (${error instanceof Error ? error.message : String(error)}); memory fallback`,
        );
      }
    }
    const existing = this.memoryGet(key);
    const set = new Set(existing ? (JSON.parse(existing) as string[]) : []);
    for (const member of members) {
      set.add(member);
    }
    this.memorySet(key, JSON.stringify([...set]));
  }

  async smembers(key: string): Promise<string[]> {
    if (this.isReady && this.client) {
      try {
        return await this.client.smembers(key);
      } catch (error) {
        this.logger.warn(
          `Redis SMEMBERS failed (${error instanceof Error ? error.message : String(error)}); memory fallback`,
        );
      }
    }
    const existing = this.memoryGet(key);
    return existing ? (JSON.parse(existing) as string[]) : [];
  }

  /** Atomic incr with optional TTL set on first hit (rate limiting). */
  async incr(key: string, ttlMs?: number): Promise<number> {
    if (this.isReady && this.client) {
      try {
        const count = await this.client.incr(key);
        if (count === 1 && ttlMs && ttlMs > 0) {
          await this.client.pexpire(key, ttlMs);
        }
        return count;
      } catch (error) {
        this.logger.warn(
          `Redis INCR failed (${error instanceof Error ? error.message : String(error)}); memory fallback`,
        );
      }
    }
    const entry = this.memory.get(key);
    const now = Date.now();
    if (!entry || (entry.expiresAt != null && entry.expiresAt <= now)) {
      this.memorySet(key, '1', ttlMs);
      return 1;
    }
    const next = Number(entry.value) + 1;
    this.memory.set(key, {
      value: String(Number.isFinite(next) ? next : 1),
      expiresAt: entry.expiresAt,
    });
    return Number.isFinite(next) ? next : 1;
  }

  private memoryGet(key: string): string | null {
    const entry = this.memory.get(key);
    if (!entry) {
      return null;
    }
    if (entry.expiresAt != null && entry.expiresAt <= Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return entry.value;
  }

  private memorySet(key: string, value: string, ttlMs?: number): void {
    this.memory.set(key, {
      value,
      expiresAt: ttlMs && ttlMs > 0 ? Date.now() + ttlMs : null,
    });
  }
}
