import { BadRequestException } from '@nestjs/common';
import { CacheService } from '../redis/cache.service';
import { RedisService } from '../redis/redis.service';
import { DomainsService } from './domains.service';

describe('DomainsService', () => {
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const query = jest.fn();
  const controlDb = {
    getDataSource: jest.fn().mockResolvedValue({ query }),
  };
  const previousHost = process.env.REDIS_HOST;
  let redis: RedisService;
  let service: DomainsService;

  beforeEach(async () => {
    delete process.env.REDIS_HOST;
    jest.clearAllMocks();
    process.env.DOMAIN_VERIFY_ALLOW_LOCAL = 'true';
    process.env.TENANT_BASE_DOMAIN = 'school.plentywise.local';
    redis = new RedisService();
    await redis.onModuleInit();
    service = new DomainsService(controlDb as never, audit as never, new CacheService(redis));
  });

  afterEach(async () => {
    await redis.onModuleDestroy();
    if (previousHost === undefined) {
      delete process.env.REDIS_HOST;
    } else {
      process.env.REDIS_HOST = previousHost;
    }
  });

  it('verifies custom .local hostnames when a challenge token is present', async () => {
    query
      .mockResolvedValueOnce([{ id: 'tenant-1', slug: 'demo' }]) // assertTenant
      .mockResolvedValueOnce([
        {
          id: 'domain-1',
          hostname: 'portal.demo.local',
          kind: 'custom',
          is_primary: false,
          verified_at: null,
          verification_token: 'abcdefghijklmnopqrstuvwxyz012345',
          verification_method: 'dns_txt',
          last_checked_at: null,
        },
      ])
      .mockResolvedValueOnce([]) // last_checked_at
      .mockResolvedValueOnce([]) // mark verified
      .mockResolvedValueOnce([
        {
          id: 'domain-1',
          hostname: 'portal.demo.local',
          kind: 'custom',
          is_primary: false,
          verified_at: new Date('2026-01-01T00:00:00.000Z'),
          verification_token: 'abcdefghijklmnopqrstuvwxyz012345',
          verification_method: 'dns_txt',
          last_checked_at: new Date('2026-01-01T00:00:00.000Z'),
        },
      ]);

    const result = await service.verify('tenant-1', 'actor-1', 'domain-1');
    expect(result.verifiedAt).toBeTruthy();
    expect(result.kind).toBe('custom');
    expect(audit.record).toHaveBeenCalled();
  });

  it('rejects adding a foreign platform subdomain as a custom domain', async () => {
    query.mockResolvedValueOnce([{ id: 'tenant-1', slug: 'alhikmah' }]);
    await expect(
      service.add('tenant-1', 'actor-1', {
        hostname: 'other.school.plentywise.local',
        isPrimary: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects adding the already-provisioned platform subdomain again', async () => {
    query.mockResolvedValueOnce([{ id: 'tenant-1', slug: 'alhikmah' }]);
    await expect(
      service.add('tenant-1', 'actor-1', {
        hostname: 'alhikmah.school.plentywise.local',
        isPrimary: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
