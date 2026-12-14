import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  PermissionKeys,
  hasPermissionGrant,
  type GrantTuple,
} from '@plentywise/authz';
import type { SendCommunicationRequest } from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { MailAdapter } from '../mail/mail.adapter';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import { deliverNonEmailChannel } from './channel-adapters';

/**
 * INV-15: tenant-facing messages use tenant branding from settings.
 * Delivery is honest: queued when SMTP missing, sent/failed from adapter result.
 */
@Injectable()
export class CommunicationsService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
    private readonly mail: MailAdapter,
  ) {}

  async send(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: SendCommunicationRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.comms');
    if (!hasPermissionGrant(grants, PermissionKeys.COMMS_SEND)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const brandingRows = await ds.query(
      `
      SELECT key, value_json
      FROM settings
      WHERE scope_type = 'tenant' AND is_active
        AND key IN ('branding.theme', 'branding.display_name', 'branding.from_email')
      `,
    );
    const branding: Record<string, unknown> = {};
    for (const row of brandingRows) {
      branding[row.key] = row.value_json;
    }
    const displayName = String(branding['branding.display_name'] ?? 'Plentywise School').replace(
      /^"|"$/g,
      '',
    );
    const fromEmailRaw = branding['branding.from_email'];
    const fromEmail =
      typeof fromEmailRaw === 'string'
        ? fromEmailRaw.replace(/^"|"$/g, '')
        : 'noreply@school.local';
    const body = `${input.bodyText}\n\n— ${displayName}`;

    let status: 'queued' | 'sent' | 'failed' = 'queued';
    let providerRef: string | null = null;
    let errorMessage: string | null = null;
    let sentAt: string | null = null;

    if (input.channel === 'email') {
      const delivery = await this.mail.send({
        from: fromEmail,
        to: input.recipient,
        subject: input.subject,
        bodyText: body,
      });
      status = delivery.status;
      providerRef = delivery.providerRef;
      if (delivery.status === 'failed') {
        errorMessage = delivery.error;
      }
      if (delivery.status === 'sent') {
        sentAt = new Date().toISOString();
      }
    } else if (input.channel === 'sms' || input.channel === 'whatsapp' || input.channel === 'push') {
      const delivery = await deliverNonEmailChannel({
        channel: input.channel,
        fromName: displayName,
        recipient: input.recipient,
        subject: input.subject,
        bodyText: body,
      });
      status = delivery.status;
      providerRef = delivery.providerRef;
      if (delivery.status === 'failed') {
        errorMessage = delivery.error;
      }
      if (delivery.status === 'sent') {
        sentAt = new Date().toISOString();
      }
    } else {
      status = 'failed';
      providerRef = 'channel-unsupported';
      errorMessage = `Unsupported communication channel: ${input.channel}`;
    }

    const rows = await ds.query(
      `
      INSERT INTO communication_outbox (
        channel, recipient, subject, body_text, branding_json, status,
        provider_ref, error_message, created_by, sent_at
      )
      VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10::timestamptz)
      RETURNING id, channel, recipient, subject, status, created_at, sent_at, provider_ref, error_message
      `,
      [
        input.channel,
        input.recipient,
        input.subject,
        body,
        JSON.stringify({ ...branding, 'branding.display_name': displayName }),
        status,
        providerRef,
        errorMessage,
        actorId,
        sentAt,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'comms.send',
      resource: `comms:${rows[0].id}`,
      payload: { channel: input.channel, recipient: input.recipient, status },
    });
    return {
      id: rows[0].id,
      channel: rows[0].channel,
      recipient: rows[0].recipient,
      subject: rows[0].subject,
      status: rows[0].status,
      brandingApplied: true,
      providerRef: rows[0].provider_ref,
      errorMessage: rows[0].error_message,
      createdAt: new Date(rows[0].created_at).toISOString(),
      sentAt: rows[0].sent_at ? new Date(rows[0].sent_at).toISOString() : null,
    };
  }

  async list(tenantId: string, grants: GrantTuple[]) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.comms');
    if (!hasPermissionGrant(grants, PermissionKeys.COMMS_SEND)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, channel, recipient, subject, status, created_at, sent_at, provider_ref, error_message
      FROM communication_outbox
      ORDER BY created_at DESC
      LIMIT 100
      `,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      channel: row.channel,
      recipient: row.recipient,
      subject: row.subject,
      status: row.status,
      providerRef: row.provider_ref,
      errorMessage: row.error_message,
      createdAt: new Date(row.created_at as Date).toISOString(),
      sentAt: row.sent_at ? new Date(row.sent_at as Date).toISOString() : null,
    }));
  }
}
