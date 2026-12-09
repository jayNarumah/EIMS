import {
  Controller,
  ForbiddenException,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { secureEquals } from '../common/secure-compare';
import { ReportingService } from './reporting.service';

@Controller('platform/internal/jobs')
export class InternalReportingJobsController {
  constructor(private readonly reporting: ReportingService) {}

  @Post('reports/run-due')
  async runDue(@Headers('x-plentywise-worker-secret') secret?: string) {
    const expected = process.env.WORKER_SHARED_SECRET ?? '';
    if (!expected) {
      throw new ForbiddenException('WORKER_SHARED_SECRET is not configured');
    }
    if (!secureEquals(secret, expected)) {
      throw new UnauthorizedException('Invalid worker secret');
    }
    const delivered = await this.reporting.runDueSchedules();
    return { delivered };
  }
}
