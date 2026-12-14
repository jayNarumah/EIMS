import { RedisService } from '../redis/redis.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const previousHost = process.env.REDIS_HOST;

  afterEach(() => {
    if (previousHost === undefined) {
      delete process.env.REDIS_HOST;
    } else {
      process.env.REDIS_HOST = previousHost;
    }
  });

  it('returns ok payload', () => {
    delete process.env.REDIS_HOST;
    const redis = new RedisService();
    const controller = new HealthController(
      { getDataSource: jest.fn() } as never,
      redis,
    );
    const result = controller.getHealth();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('plentywise-api');
  });

  it('reports ready when control DB answers', async () => {
    delete process.env.REDIS_HOST;
    const redis = new RedisService();
    await redis.onModuleInit();
    const controller = new HealthController(
      {
        getDataSource: jest.fn().mockResolvedValue({
          query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
        }),
      } as never,
      redis,
    );
    const result = await controller.getReady();
    expect(result.status).toBe('ok');
    expect(result.checks?.controlDb?.status).toBe('ok');
    expect(result.checks?.redis?.status).toBe('ok');
    await redis.onModuleDestroy();
  });
});
