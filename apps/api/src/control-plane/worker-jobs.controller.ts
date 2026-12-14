import {
  Controller,
  ForbiddenException,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { secureEquals } from '../common/secure-compare';
import { SslIssuanceService } from '../domains/ssl-issuance.service';
import { MailAdapter } from '../mail/mail.adapter';
import { ControlDataSourceService } from './control-data-source.service';
import { ProvisioningService } from './provisioning.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

/**
 * Internal worker callback — authenticated by shared secret, not platform sessions.
 */
@Controller('platform/internal/jobs')
export class WorkerJobsController {
  constructor(
    private readonly provisioning: ProvisioningService,
    private readonly ssl: SslIssuanceService,
    private readonly controlDb: ControlDataSourceService,
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly mail: MailAdapter,
  ) {}

  private assertWorker(secret?: string) {
    const expected = process.env.WORKER_SHARED_SECRET ?? '';
    if (!expected) {
      throw new ForbiddenException('WORKER_SHARED_SECRET is not configured');
    }
    if (!secureEquals(secret, expected)) {
      throw new UnauthorizedException('Invalid worker secret');
    }
  }

  @Post('provisioning/retry-due')
  async retryDue(@Headers('x-plentywise-worker-secret') secret?: string) {
    this.assertWorker(secret);
    const retried = await this.provisioning.retryFailedJobs();
    return { retried: retried.length, jobs: retried };
  }

  @Post('domains/ssl/renew-due')
  async renewSsl(@Headers('x-plentywise-worker-secret') secret?: string) {
    this.assertWorker(secret);
    return this.ssl.renewDue();
  }

  /** WORK-01b: flush queued tenant-branded email across active tenants. */
  @Post('comms/mail/flush-due')
  async flushMail(@Headers('x-plentywise-worker-secret') secret?: string) {
    this.assertWorker(secret);
    const ds = await this.controlDb.getDataSource();
    const tenants = await ds.query(
      `
      SELECT id FROM tenants
      WHERE status = 'active'
      ORDER BY created_at ASC
      LIMIT 100
      `,
    );
    let delivered = 0;
    for (const tenant of tenants) {
      try {
        const tenantDs = await this.tenantRuntime.getDataSource(String(tenant.id));
        const queued = await tenantDs.query(
          `
          SELECT id, recipient, subject, body_text, branding_json
          FROM communication_outbox
          WHERE channel = 'email' AND status = 'queued'
          ORDER BY created_at ASC
          LIMIT 25
          `,
        );
        for (const row of queued) {
          const branding =
            typeof row.branding_json === 'object' && row.branding_json
              ? (row.branding_json as Record<string, unknown>)
              : {};
          const fromRaw = branding['branding.from_email'];
          const from =
            typeof fromRaw === 'string'
              ? fromRaw.replace(/^"|"$/g, '')
              : 'noreply@school.local';
          const result = await this.mail.send({
            from,
            to: String(row.recipient),
            subject: String(row.subject),
            bodyText: String(row.body_text),
          });
          if (result.status === 'sent') {
            await tenantDs.query(
              `
              UPDATE communication_outbox
              SET status = 'sent', provider_ref = $2, error_message = NULL, sent_at = NOW()
              WHERE id = $1
              `,
              [row.id, result.providerRef],
            );
            delivered += 1;
          } else if (result.status === 'failed') {
            await tenantDs.query(
              `
              UPDATE communication_outbox
              SET status = 'failed', provider_ref = $2, error_message = $3
              WHERE id = $1
              `,
              [row.id, result.providerRef, result.error],
            );
          }
        }
      } catch {
        // Skip tenants whose DBs are unavailable; worker will retry later.
      }
    }
    return { delivered };
  }
}
