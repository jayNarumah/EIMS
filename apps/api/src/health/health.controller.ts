import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import type { HealthResponse } from '@plentywise/contracts';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import { RedisService } from '../redis/redis.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  getHealth(): HealthResponse {
    return {
      status: 'ok',
      service: 'plentywise-api',
      timestamp: new Date().toISOString(),
    };
  }

  /** Readiness: control DB must be reachable; Redis is reported when configured. */
  @Get('ready')
  async getReady(): Promise<HealthResponse> {
    const checks: NonNullable<HealthResponse['checks']> = {};
    try {
      const ds = await this.controlDb.getDataSource();
      await ds.query('SELECT 1');
      checks.controlDb = { status: 'ok' };
    } catch (error) {
      checks.controlDb = {
        status: 'error',
        detail: error instanceof Error ? error.message : 'unreachable',
      };
      throw new ServiceUnavailableException({
        status: 'degraded',
        service: 'plentywise-api',
        timestamp: new Date().toISOString(),
        checks,
      });
    }

    if (this.redis.isConfigured) {
      const ok = await this.redis.ping();
      checks.redis = ok
        ? { status: 'ok' }
        : { status: 'error', detail: 'configured but unreachable; using memory fallback' };
    } else {
      checks.redis = { status: 'ok', detail: 'disabled (REDIS_HOST unset)' };
    }

    return {
      status: 'ok',
      service: 'plentywise-api',
      timestamp: new Date().toISOString(),
      checks,
    };
  }
}
