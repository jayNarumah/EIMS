import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns ok payload', () => {
    const controller = new HealthController({
      getDataSource: jest.fn(),
    } as never);
    const result = controller.getHealth();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('plentywise-api');
  });

  it('reports ready when control DB answers', async () => {
    const controller = new HealthController({
      getDataSource: jest.fn().mockResolvedValue({
        query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
      }),
    } as never);
    const result = await controller.getReady();
    expect(result.status).toBe('ok');
    expect(result.checks?.controlDb?.status).toBe('ok');
  });
});
