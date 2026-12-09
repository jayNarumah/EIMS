import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns worker ok', () => {
    expect(new HealthController().getHealth().service).toBe('plentywise-worker');
  });
});
