import {
  Controller,
  ForbiddenException,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { secureEquals } from '../common/secure-compare';
import { ProvisioningService } from './provisioning.service';

/**
 * Internal worker callback — authenticated by shared secret, not platform sessions.
 */
@Controller('platform/internal/jobs')
export class WorkerJobsController {
  constructor(private readonly provisioning: ProvisioningService) {}

  @Post('provisioning/retry-due')
  async retryDue(@Headers('x-plentywise-worker-secret') secret?: string) {
    const expected = process.env.WORKER_SHARED_SECRET ?? '';
    if (!expected) {
      throw new ForbiddenException('WORKER_SHARED_SECRET is not configured');
    }
    if (!secureEquals(secret, expected)) {
      throw new UnauthorizedException('Invalid worker secret');
    }
    const retried = await this.provisioning.retryFailedJobs();
    return { retried: retried.length, jobs: retried };
  }
}
