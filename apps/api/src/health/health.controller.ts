import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import type { HealthResponse } from '@plentywise/contracts';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';

@Controller('health')
export class HealthController {
  constructor(private readonly controlDb: ControlDataSourceService) {}

  @Get()
  getHealth(): HealthResponse {
    return {
      status: 'ok',
      service: 'plentywise-api',
      timestamp: new Date().toISOString(),
    };
  }

  /** Readiness: control DB must be reachable for traffic admission. */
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
    return {
      status: 'ok',
      service: 'plentywise-api',
      timestamp: new Date().toISOString(),
      checks,
    };
  }
}
