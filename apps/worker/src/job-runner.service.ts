import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';

/**
 * Processes provisioning retry jobs by calling the API internal endpoint.
 * Also polls Redis on an interval to enqueue due retries.
 */
@Injectable()
export class JobRunnerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobRunnerService.name);
  private connection: IORedis | null = null;
  private worker: Worker | null = null;
  private queue: Queue | null = null;
  private pollTimer: NodeJS.Timeout | null = null;

  async onModuleInit() {
    if (process.env.WORKER_ENABLED === 'false') {
      this.logger.warn('Worker queue disabled (WORKER_ENABLED=false)');
      return;
    }
    try {
      this.connection = new IORedis({
        host: process.env.REDIS_HOST ?? 'localhost',
        port: Number(process.env.REDIS_PORT ?? 6381),
        maxRetriesPerRequest: null,
      });
      this.queue = new Queue('plentywise-jobs', { connection: this.connection });
      this.worker = new Worker(
        'plentywise-jobs',
        async (job) => {
          if (job.name === 'provisioning.retry-due') {
            return this.retryDueProvisioning();
          }
          if (job.name === 'reports.run-due') {
            return this.runDueReports();
          }
          if (job.name === 'domains.ssl.renew-due') {
            return this.runDueSsl();
          }
          if (job.name === 'comms.mail.flush-due') {
            return this.flushDueMail();
          }
          this.logger.warn(`Unknown job ${job.name}`);
          return { ok: false, reason: 'unknown_job' };
        },
        { connection: this.connection.duplicate() },
      );
      this.logger.log('BullMQ worker listening on plentywise-jobs');

      const pollMs = Number(process.env.WORKER_POLL_MS ?? 30000);
      const enqueue = (name: string) =>
        void this.queue
          ?.add(name, { requestedAt: new Date().toISOString() }, { removeOnComplete: 20, removeOnFail: 50 })
          .catch((error) =>
            this.logger.warn(`Failed to enqueue ${name}: ${(error as Error).message}`),
          );
      this.pollTimer = setInterval(() => {
        enqueue('provisioning.retry-due');
        enqueue('reports.run-due');
        enqueue('domains.ssl.renew-due');
        enqueue('comms.mail.flush-due');
      }, pollMs);
      // Kick once at startup.
      await this.queue.add(
        'provisioning.retry-due',
        { requestedAt: new Date().toISOString() },
        { removeOnComplete: 20, removeOnFail: 50 },
      );
      await this.queue.add(
        'reports.run-due',
        { requestedAt: new Date().toISOString() },
        { removeOnComplete: 20, removeOnFail: 50 },
      );
      await this.queue.add(
        'domains.ssl.renew-due',
        { requestedAt: new Date().toISOString() },
        { removeOnComplete: 20, removeOnFail: 50 },
      );
      await this.queue.add(
        'comms.mail.flush-due',
        { requestedAt: new Date().toISOString() },
        { removeOnComplete: 20, removeOnFail: 50 },
      );
    } catch (error) {
      this.logger.warn(`Redis unavailable; worker idle: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit();
  }

  private async retryDueProvisioning(): Promise<{ ok: boolean; retried?: number; error?: string }> {
    const secret = process.env.WORKER_SHARED_SECRET ?? '';
    if (!secret) {
      this.logger.warn('WORKER_SHARED_SECRET missing; skipping provisioning retries');
      return { ok: false, error: 'missing_secret' };
    }
    const apiBase = process.env.API_INTERNAL_BASE ?? 'http://127.0.0.1:3100/api/v1';
    try {
      const response = await fetch(`${apiBase}/platform/internal/jobs/provisioning/retry-due`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-plentywise-worker-secret': secret,
        },
      });
      const body = (await response.json()) as { retried?: number; message?: string };
      if (!response.ok) {
        this.logger.warn(`Provisioning retry call failed: ${body.message ?? response.status}`);
        return { ok: false, error: body.message ?? String(response.status) };
      }
      this.logger.log(`Provisioning retries processed: ${body.retried ?? 0}`);
      return { ok: true, retried: body.retried ?? 0 };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Provisioning retry request error: ${message}`);
      return { ok: false, error: message };
    }
  }

  private async runDueReports(): Promise<{ ok: boolean; delivered?: number; error?: string }> {
    return this.callInternalJob<{ delivered?: number }>(
      'reports/run-due',
      'Report schedule',
      (body) => ({ ok: true, delivered: body.delivered ?? 0 }),
    );
  }

  /** WORK-01b: renew/issue SSL for verified domains nearing expiry. */
  private async runDueSsl(): Promise<{ ok: boolean; processed?: number; error?: string }> {
    return this.callInternalJob<{ processed?: number }>(
      'domains/ssl/renew-due',
      'SSL renew',
      (body) => ({ ok: true, processed: body.processed ?? 0 }),
    );
  }

  /** WORK-01b: flush queued branded outbound mail. */
  private async flushDueMail(): Promise<{ ok: boolean; delivered?: number; error?: string }> {
    return this.callInternalJob<{ delivered?: number }>(
      'comms/mail/flush-due',
      'Mail flush',
      (body) => ({ ok: true, delivered: body.delivered ?? 0 }),
    );
  }

  private async callInternalJob<T extends Record<string, unknown>>(
    path: string,
    label: string,
    mapOk: (body: T) => { ok: true } & Record<string, unknown>,
  ): Promise<{ ok: boolean; error?: string } & Record<string, unknown>> {
    const secret = process.env.WORKER_SHARED_SECRET ?? '';
    if (!secret) {
      this.logger.warn(`WORKER_SHARED_SECRET missing; skipping ${label}`);
      return { ok: false, error: 'missing_secret' };
    }
    const apiBase = process.env.API_INTERNAL_BASE ?? 'http://127.0.0.1:3100/api/v1';
    try {
      const response = await fetch(`${apiBase}/platform/internal/jobs/${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-plentywise-worker-secret': secret,
        },
      });
      const body = (await response.json()) as T & { message?: string };
      if (!response.ok) {
        this.logger.warn(`${label} call failed: ${body.message ?? response.status}`);
        return { ok: false, error: body.message ?? String(response.status) };
      }
      this.logger.log(`${label} processed`);
      return mapOk(body);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`${label} request error: ${message}`);
      return { ok: false, error: message };
    }
  }
}
