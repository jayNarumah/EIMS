import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

export const CacheKeys = {
  host: (hostname: string) => `pw:cache:host:${hostname.trim().toLowerCase()}`,
  tenantHosts: (tenantId: string) => `pw:cache:tenant:${tenantId}:hosts`,
  entitlements: (tenantId: string) => `pw:cache:entitlements:${tenantId}`,
  branding: (tenantId: string) => `pw:cache:branding:${tenantId}`,
  platformBranding: () => 'pw:cache:platform:branding',
} as const;

export const CacheTtlMs = {
  host: 60_000,
  entitlements: 30_000,
  branding: 120_000,
  platformBranding: 300_000,
} as const;

@Injectable()
export class CacheService {
  constructor(private readonly redis: RedisService) {}

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.redis.get(key);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      await this.redis.del(key);
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlMs: number): Promise<void> {
    await this.redis.set(key, JSON.stringify(value), ttlMs);
  }

  async getOrSet<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    const cached = await this.getJson<T>(key);
    if (cached != null) {
      return cached;
    }
    const fresh = await loader();
    await this.setJson(key, fresh, ttlMs);
    return fresh;
  }

  async invalidate(...keys: string[]): Promise<void> {
    await this.redis.del(...keys.filter(Boolean));
  }

  async rememberHost(tenantId: string, hostname: string): Promise<void> {
    const host = hostname.trim().toLowerCase();
    if (!host) {
      return;
    }
    await this.redis.sadd(CacheKeys.tenantHosts(tenantId), host);
  }

  async invalidateTenant(tenantId: string): Promise<void> {
    const hosts = await this.redis.smembers(CacheKeys.tenantHosts(tenantId));
    const hostKeys = hosts.map((host) => CacheKeys.host(host));
    await this.redis.del(
      ...hostKeys,
      CacheKeys.tenantHosts(tenantId),
      CacheKeys.entitlements(tenantId),
      CacheKeys.branding(tenantId),
    );
  }

  async invalidateEntitlements(tenantId: string): Promise<void> {
    await this.redis.del(CacheKeys.entitlements(tenantId));
  }

  async invalidateBranding(tenantId: string): Promise<void> {
    await this.redis.del(CacheKeys.branding(tenantId));
  }

  async invalidatePlatformBranding(): Promise<void> {
    await this.redis.del(CacheKeys.platformBranding());
  }
}
