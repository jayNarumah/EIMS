import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import { PaymentsService } from './payments.service';
import { PaystackClient } from './paystack.client';

@Injectable()
export class PaystackWebhookService {
  private readonly logger = new Logger(PaystackWebhookService.name);

  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly payments: PaymentsService,
    private readonly paystack: PaystackClient,
  ) {}

  async handle(rawBody: Buffer, signature: string | undefined) {
    const signatureOk = this.paystack.verifyWebhookSignature(rawBody, signature);
    if (!signatureOk) {
      throw new UnauthorizedException('Invalid Paystack webhook signature');
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new UnauthorizedException('Invalid Paystack webhook body');
    }

    const eventType = String(payload.event ?? 'unknown');
    const data =
      payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : {};
    const reference = data.reference ? String(data.reference) : null;
    const metadata =
      data.metadata && typeof data.metadata === 'object'
        ? (data.metadata as Record<string, unknown>)
        : {};
    const tenantId =
      metadata.tenantId || metadata.tenant_id
        ? String(metadata.tenantId ?? metadata.tenant_id)
        : null;
    const eventKey = [
      eventType,
      reference ?? 'noref',
      String(data.id ?? data.transfer_code ?? payload.id ?? Date.now()),
    ].join(':');

    const ds = await this.controlDb.getDataSource();
    const existing = await ds.query(
      `SELECT id, status FROM paystack_webhook_events WHERE event_key = $1`,
      [eventKey],
    );
    if (existing.length && existing[0].status === 'processed') {
      return { accepted: true, duplicate: true, eventType, reference };
    }

    let eventId: string;
    if (existing.length) {
      eventId = String(existing[0].id);
      await ds.query(
        `
        UPDATE paystack_webhook_events
        SET signature_ok = TRUE, payload_json = $2::jsonb, status = 'received', error_message = NULL
        WHERE id = $1
        `,
        [eventId, JSON.stringify(payload)],
      );
    } else {
      const inserted = await ds.query(
        `
        INSERT INTO paystack_webhook_events (
          event_key, event_type, reference, tenant_id, status, signature_ok, payload_json
        )
        VALUES ($1,$2,$3,$4,'received',TRUE,$5::jsonb)
        RETURNING id
        `,
        [eventKey, eventType, reference, tenantId, JSON.stringify(payload)],
      );
      eventId = String(inserted[0].id);
    }

    try {
      if (eventType === 'charge.success' && reference) {
        // SEC-B14: resolve tenant from payment_reference_index only — ignore metadata.tenantId.
        const resolvedTenantId = await this.payments.resolveTenantIdForReference(reference);
        if (!resolvedTenantId) {
          throw new Error('Unable to resolve tenant for Paystack charge');
        }
        if (tenantId && tenantId !== resolvedTenantId) {
          this.logger.warn(
            `Ignoring mismatched metadata.tenantId=${tenantId} for reference=${reference}`,
          );
        }
        await this.payments.settleFeeCheckoutFromWebhook(resolvedTenantId, reference);
        await ds.query(
          `
          UPDATE paystack_webhook_events
          SET tenant_id = $2::uuid, status = 'processed', processed_at = NOW()
          WHERE id = $1
          `,
          [eventId, resolvedTenantId],
        );
      } else if (
        (eventType === 'transfer.success' ||
          eventType === 'transfer.failed' ||
          eventType === 'transfer.reversed') &&
        reference
      ) {
        const resolvedTenantId =
          await this.payments.resolveTenantIdForPayoutReference(reference);
        if (resolvedTenantId) {
          if (tenantId && tenantId !== resolvedTenantId) {
            this.logger.warn(
              `Ignoring mismatched metadata.tenantId=${tenantId} for payout reference=${reference}`,
            );
          }
          await this.payments.settlePayrollPayoutFromWebhook(
            resolvedTenantId,
            reference,
            eventType === 'transfer.success' ? 'success' : 'failed',
            data,
          );
          await ds.query(
            `
            UPDATE paystack_webhook_events
            SET tenant_id = $2::uuid, status = 'processed', processed_at = NOW()
            WHERE id = $1
            `,
            [eventId, resolvedTenantId],
          );
        } else {
          await ds.query(
            `
            UPDATE paystack_webhook_events
            SET status = 'ignored', processed_at = NOW(), error_message = $2
            WHERE id = $1
            `,
            [eventId, 'No matching payroll payout reference'],
          );
        }
      } else {
        await ds.query(
          `
          UPDATE paystack_webhook_events
          SET status = 'ignored', processed_at = NOW()
          WHERE id = $1
          `,
          [eventId],
        );
      }
      return { accepted: true, duplicate: false, eventType, reference };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Paystack webhook processing failed (${eventType}): ${message}`);
      await ds.query(
        `
        UPDATE paystack_webhook_events
        SET status = 'failed', error_message = $2, processed_at = NOW()
        WHERE id = $1
        `,
        [eventId, message.slice(0, 1000)],
      );
      throw error;
    }
  }
}
