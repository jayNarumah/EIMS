import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PermissionKeys,
  grantAllows,
  hasPermissionGrant,
  type GrantTuple,
} from '@plentywise/authz';
import type {
  ExecutePayrollPayoutRequest,
  InitiateFeeCheckoutRequest,
  InitiateGroupFeeCheckoutRequest,
  VerifyFeeCheckoutRequest,
} from '@plentywise/contracts';
import { randomBytes } from 'node:crypto';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { OperationsService } from '../reporting/operations.service';
import { DomainGatesService } from '../security/domain-gates.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import { isPaystackConfigured } from './ecms-payment-keys';
import { PaystackClient, type PaystackChannel } from './paystack.client';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
    private readonly paystack: PaystackClient,
    private readonly gates: DomainGatesService,
    private readonly controlDb: ControlDataSourceService,
    private readonly operations: OperationsService,
  ) {}

  publicConfig() {
    return this.paystack.getPublicConfig();
  }

  async resolveTenantIdForReference(reference: string): Promise<string | null> {
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `SELECT tenant_id FROM payment_reference_index WHERE reference = $1 AND kind = 'fee'`,
      [reference],
    );
    return rows[0]?.tenant_id ? String(rows[0].tenant_id) : null;
  }

  async resolveTenantIdForPayoutReference(reference: string): Promise<string | null> {
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `SELECT tenant_id FROM payment_reference_index WHERE reference = $1 AND kind = 'payout'`,
      [reference],
    );
    return rows[0]?.tenant_id ? String(rows[0].tenant_id) : null;
  }

  async settleFeeCheckoutFromWebhook(tenantId: string, reference: string) {
    return this.verifyFeeCheckout(tenantId, null, null, { reference }, { source: 'webhook' });
  }

  async settlePayrollPayoutFromWebhook(
    tenantId: string,
    reference: string,
    status: 'success' | 'failed',
    raw: Record<string, unknown>,
  ) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await ds.query(
      `
      UPDATE payroll_payouts
      SET status = $2,
          error_message = CASE WHEN $2 = 'failed' THEN COALESCE(error_message, 'Paystack transfer failed') ELSE NULL END,
          completed_at = CASE WHEN $2 = 'success' THEN NOW() ELSE completed_at END,
          raw_json = $3::jsonb
      WHERE reference = $1
      `,
      [reference, status, JSON.stringify(raw)],
    );
  }

  async initiateFeeCheckout(
    tenantId: string,
    actor: { staffId?: string; familyUserId?: string },
    grants: GrantTuple[] | null,
    input: InitiateFeeCheckoutRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    if (!isPaystackConfigured()) {
      throw new ForbiddenException('Payment provider is not configured');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertOnlineCheckoutEnabled(ds);
    const invoices = await ds.query(
      `
      SELECT id, branch_id, student_id, amount_minor, currency, status
      FROM fee_invoices WHERE id = $1
      `,
      [input.invoiceId],
    );
    if (!invoices.length) {
      throw new NotFoundException('Invoice not found');
    }
    const invoice = invoices[0];
    if (invoice.status === 'void' || invoice.status === 'paid') {
      throw new BadRequestException(`Cannot checkout invoice in status ${invoice.status}`);
    }
    if (grants) {
      if (!hasPermissionGrant(grants, PermissionKeys.FEES_CHECKOUT_INITIATE)) {
        throw new ForbiddenException('Insufficient permissions');
      }
      if (!grantAllows(grants, PermissionKeys.FEES_CHECKOUT_INITIATE, 'branch', String(invoice.branch_id))) {
        throw new ForbiddenException('Branch access denied');
      }
    } else if (actor.familyUserId) {
      const links = await ds.query(
        `
        SELECT 1 FROM family_student_links
        WHERE family_user_id = $1 AND student_id = $2 AND verified_at IS NOT NULL
        `,
        [actor.familyUserId, invoice.student_id],
      );
      if (!links.length) {
        throw new ForbiddenException('Invoice student is not linked to this family account');
      }
    } else {
      throw new ForbiddenException('Authentication required');
    }

    const paid = await ds.query(
      `SELECT COALESCE(SUM(amount_minor),0)::text AS paid FROM fee_payments WHERE invoice_id = $1`,
      [input.invoiceId],
    );
    const outstanding = Number(invoice.amount_minor) - Number(paid[0].paid);
    if (outstanding <= 0) {
      throw new BadRequestException('Invoice is already fully paid');
    }

    const reference = `pw_fee_${randomBytes(12).toString('hex')}`;
    const channels = await this.resolvePaystackChannels(ds);
    const init = await this.paystack.initializeTransaction({
      email: input.payerEmail,
      amountMinor: outstanding,
      currency: String(invoice.currency || 'NGN'),
      reference,
      callbackUrl: input.callbackUrl,
      channels,
      metadata: {
        tenantId,
        invoiceId: input.invoiceId,
        branchId: invoice.branch_id,
        custom_fields: [
          {
            display_name: 'Invoice',
            variable_name: 'invoice_id',
            value: input.invoiceId,
          },
        ],
      },
    });
    if (!init.accessCode && !init.authorizationUrl) {
      throw new BadRequestException('Paystack did not return checkout credentials');
    }

    const rows = await ds.query(
      `
      INSERT INTO payment_intents (
        invoice_id, branch_id, provider, reference, amount_minor, currency, status,
        authorization_url, provider_ref, payer_email,
        initiated_by_family_user_id, initiated_by_staff_id, raw_json
      )
      VALUES ($1,$2,'paystack',$3,$4,$5,'initialized',$6,$7,$8,$9,$10,$11::jsonb)
      RETURNING id, reference, authorization_url, provider_ref, amount_minor, currency, status, created_at
      `,
      [
        input.invoiceId,
        invoice.branch_id,
        reference,
        outstanding,
        invoice.currency,
        init.authorizationUrl || null,
        init.accessCode || null,
        input.payerEmail,
        actor.familyUserId ?? null,
        actor.staffId ?? null,
        JSON.stringify(init.raw),
      ],
    );
    await this.indexPaymentReference(tenantId, reference, 'fee');
    await this.audit.record({
      tenantId,
      actorId: actor.staffId ?? actor.familyUserId ?? null,
      action: 'fees.checkout.initiate',
      resource: `payment_intent:${rows[0].id}`,
      payload: { invoiceId: input.invoiceId, amountMinor: outstanding, channels },
    });
    return {
      id: rows[0].id,
      reference: rows[0].reference,
      authorizationUrl: rows[0].authorization_url,
      accessCode: rows[0].provider_ref,
      amountMinor: Number(rows[0].amount_minor),
      currency: rows[0].currency,
      status: rows[0].status,
      channels: channels ?? this.paystack.getPublicConfig().channels,
      publicKey: this.paystack.getPublicConfig().publicKey,
      createdAt: new Date(rows[0].created_at).toISOString(),
    };
  }

  async initiateGroupFeeCheckout(
    tenantId: string,
    actor: { staffId?: string; familyUserId?: string },
    grants: GrantTuple[] | null,
    input: InitiateGroupFeeCheckoutRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    if (!isPaystackConfigured()) {
      throw new ForbiddenException('Payment provider is not configured');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertOnlineCheckoutEnabled(ds);
    const invoices = await ds.query(
      `
      SELECT i.id, i.branch_id, i.student_id, i.amount_minor, i.currency, i.status,
             COALESCE(i.allow_partial, TRUE) AS allow_partial,
             COALESCE(i.min_payment_minor, 0) AS min_payment_minor,
             COALESCE((
               SELECT SUM(p.amount_minor) FROM fee_payments p WHERE p.invoice_id = i.id
             ), 0) AS paid_minor
      FROM fee_invoices i
      WHERE i.id = ANY($1::uuid[])
      ORDER BY i.issued_on ASC, i.created_at ASC
      `,
      [input.invoiceIds],
    );
    if (invoices.length !== input.invoiceIds.length) {
      throw new NotFoundException('One or more invoices were not found');
    }
    if (actor.familyUserId) {
      for (const invoice of invoices) {
        const links = await ds.query(
          `
          SELECT 1 FROM family_student_links
          WHERE family_user_id = $1 AND student_id = $2 AND verified_at IS NOT NULL
          `,
          [actor.familyUserId, invoice.student_id],
        );
        if (!links.length) {
          throw new ForbiddenException('Invoice student is not linked to this family account');
        }
      }
    } else if (grants) {
      if (!hasPermissionGrant(grants, PermissionKeys.FEES_CHECKOUT_INITIATE)) {
        throw new ForbiddenException('Insufficient permissions');
      }
    } else {
      throw new ForbiddenException('Authentication required');
    }

    const currency = String(invoices[0].currency);
    let totalOutstanding = 0;
    let totalMin = 0;
    let anyDisallowPartial = false;
    for (const invoice of invoices) {
      if (invoice.status === 'void' || invoice.status === 'paid') {
        throw new BadRequestException(`Cannot checkout invoice in status ${invoice.status}`);
      }
      if (String(invoice.currency) !== currency) {
        throw new BadRequestException('Group payment requires the same currency on all invoices');
      }
      const outstanding = Number(invoice.amount_minor) - Number(invoice.paid_minor);
      if (outstanding <= 0) {
        throw new BadRequestException('One or more invoices are already fully paid');
      }
      totalOutstanding += outstanding;
      if (!Boolean(invoice.allow_partial)) {
        anyDisallowPartial = true;
        totalMin += outstanding;
      } else {
        totalMin += Math.min(Number(invoice.min_payment_minor ?? 0), outstanding);
      }
    }

    const amountMinor = input.amountMinor ?? totalOutstanding;
    if (amountMinor <= 0 || amountMinor > totalOutstanding) {
      throw new BadRequestException('Payment amount must be within the outstanding balance');
    }
    if (anyDisallowPartial && amountMinor < totalOutstanding) {
      throw new BadRequestException('One or more invoices do not allow partial payment');
    }
    if (amountMinor < totalOutstanding && amountMinor < totalMin) {
      throw new BadRequestException('Payment is below the minimum accepted for the selected invoices');
    }

    const reference = `pw_fees_${randomBytes(12).toString('hex')}`;
    const channels = await this.resolvePaystackChannels(ds);
    const init = await this.paystack.initializeTransaction({
      email: input.payerEmail,
      amountMinor,
      currency,
      reference,
      callbackUrl: input.callbackUrl,
      channels,
      metadata: {
        tenantId,
        invoiceIds: input.invoiceIds,
        familyUserId: actor.familyUserId ?? null,
        custom_fields: [
          {
            display_name: 'Invoices',
            variable_name: 'invoice_count',
            value: String(input.invoiceIds.length),
          },
        ],
      },
    });
    if (!init.accessCode && !init.authorizationUrl) {
      throw new BadRequestException('Paystack did not return checkout credentials');
    }

    const rows = await ds.query(
      `
      INSERT INTO payment_intents (
        invoice_id, branch_id, provider, reference, amount_minor, currency, status,
        authorization_url, provider_ref, payer_email,
        initiated_by_family_user_id, initiated_by_staff_id, raw_json, invoice_ids_json
      )
      VALUES ($1,$2,'paystack',$3,$4,$5,'initialized',$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb)
      RETURNING id, reference, authorization_url, provider_ref, amount_minor, currency, status, created_at
      `,
      [
        invoices[0].id,
        invoices[0].branch_id,
        reference,
        amountMinor,
        currency,
        init.authorizationUrl || null,
        init.accessCode || null,
        input.payerEmail,
        actor.familyUserId ?? null,
        actor.staffId ?? null,
        JSON.stringify(init.raw),
        JSON.stringify(input.invoiceIds),
      ],
    );
    await this.indexPaymentReference(tenantId, reference, 'fee');
    await this.audit.record({
      tenantId,
      actorId: actor.staffId ?? actor.familyUserId ?? null,
      action: 'fees.checkout.group_initiate',
      resource: `payment_intent:${rows[0].id}`,
      payload: { invoiceIds: input.invoiceIds, amountMinor, channels },
    });
    return {
      id: rows[0].id,
      reference: rows[0].reference,
      authorizationUrl: rows[0].authorization_url,
      accessCode: rows[0].provider_ref,
      amountMinor: Number(rows[0].amount_minor),
      currency: rows[0].currency,
      status: rows[0].status,
      channels: channels ?? this.paystack.getPublicConfig().channels,
      publicKey: this.paystack.getPublicConfig().publicKey,
      createdAt: new Date(rows[0].created_at).toISOString(),
    };
  }

  async verifyFeeCheckout(
    tenantId: string,
    actorId: string | null,
    grants: GrantTuple[] | null,
    input: VerifyFeeCheckoutRequest,
    options?: { familyUserId?: string | null; source?: 'api' | 'webhook' },
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    if (grants && !hasPermissionGrant(grants, PermissionKeys.FEES_CHECKOUT_VERIFY)) {
      if (!hasPermissionGrant(grants, PermissionKeys.FEES_CHECKOUT_INITIATE)) {
        throw new ForbiddenException('Insufficient permissions');
      }
    }
    if (!isPaystackConfigured()) {
      throw new ForbiddenException('Payment provider is not configured');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const intents = await ds.query(`SELECT * FROM payment_intents WHERE reference = $1`, [
      input.reference,
    ]);
    if (!intents.length) {
      throw new NotFoundException('Payment intent not found');
    }
    const intent = intents[0];
    if (options?.source !== 'webhook' && options?.familyUserId) {
      await this.assertFamilyCanVerifyIntent(ds, options.familyUserId, intent);
    }
    if (intent.status === 'success') {
      return this.mapIntent(intent);
    }

    const verified = await this.paystack.verifyTransaction(input.reference);
    if (verified.status !== 'success') {
      await ds.query(
        `UPDATE payment_intents SET status = $2, raw_json = $3::jsonb WHERE id = $1 AND status <> 'success'`,
        [
          intent.id,
          verified.status === 'pending' ? 'pending' : verified.status === 'abandoned' ? 'abandoned' : 'failed',
          JSON.stringify(verified.raw),
        ],
      );
      throw new BadRequestException(`Payment not successful (${verified.status})`);
    }
    if (verified.amountMinor < Number(intent.amount_minor)) {
      await ds.query(
        `UPDATE payment_intents SET status = 'failed', raw_json = $2::jsonb WHERE id = $1 AND status <> 'success'`,
        [intent.id, JSON.stringify({ ...verified.raw, settleError: 'underpaid' })],
      );
      throw new BadRequestException('Verified amount is less than checkout amount');
    }

    const invoiceIds = this.intentInvoiceIds(intent);
    if (!invoiceIds.length) {
      throw new BadRequestException('Payment intent has no invoices');
    }

    await ds.transaction(async (manager) => {
      const claimed = await manager.query(
        `
        UPDATE payment_intents
        SET status = 'success', verified_at = NOW(), raw_json = $2::jsonb
        WHERE id = $1 AND status <> 'success'
        RETURNING id
        `,
        [intent.id, JSON.stringify(verified.raw)],
      );
      if (!claimed.length) {
        return;
      }

      const existingPayments = await manager.query(
        `SELECT 1 FROM fee_payments WHERE provider_reference = $1 LIMIT 1`,
        [input.reference],
      );
      if (existingPayments.length) {
        return;
      }

      let remaining = Number(intent.amount_minor);
      let paymentOrdinal = 0;
      for (const invoiceId of invoiceIds) {
        if (remaining <= 0) {
          break;
        }
        const invoices = await manager.query(
          `
          SELECT id, branch_id, amount_minor, currency,
                 COALESCE((
                   SELECT SUM(p.amount_minor) FROM fee_payments p WHERE p.invoice_id = fee_invoices.id
                 ), 0) AS paid_minor
          FROM fee_invoices
          WHERE id = $1
          FOR UPDATE
          `,
          [invoiceId],
        );
        if (!invoices.length) {
          continue;
        }
        const outstanding = Number(invoices[0].amount_minor) - Number(invoices[0].paid_minor);
        if (outstanding <= 0) {
          continue;
        }
        const apply = Math.min(remaining, outstanding);
        paymentOrdinal += 1;
        const providerReference =
          paymentOrdinal === 1 ? input.reference : `${input.reference}#${paymentOrdinal}`;
        const inserted = await manager.query(
          `
          INSERT INTO fee_payments (
            invoice_id, branch_id, amount_minor, currency, paid_at, method,
            payment_intent_id, provider_reference
          )
          VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()), 'paystack', $6, $7)
          RETURNING id
          `,
          [
            invoiceId,
            invoices[0].branch_id,
            apply,
            invoices[0].currency,
            verified.paidAt,
            intent.id,
            providerReference,
          ],
        );
        const journalEntryId = await this.operations.postFeeReceiptJournal(manager, {
          branchId: String(invoices[0].branch_id),
          amountMinor: apply,
          method: 'paystack',
          actorId,
          memo: `Paystack ${input.reference} / invoice ${invoiceId}`,
        });
        if (journalEntryId) {
          await manager.query(`UPDATE fee_payments SET journal_entry_id = $2 WHERE id = $1`, [
            inserted[0].id,
            journalEntryId,
          ]);
        }
        const paid = await manager.query(
          `SELECT COALESCE(SUM(amount_minor),0)::text AS paid FROM fee_payments WHERE invoice_id = $1`,
          [invoiceId],
        );
        const paidMinor = Number(paid[0].paid);
        const invoiceAmount = Number(invoices[0].amount_minor);
        const status =
          paidMinor <= 0 ? 'open' : paidMinor >= invoiceAmount ? 'paid' : 'partial';
        await manager.query(`UPDATE fee_invoices SET status = $2 WHERE id = $1`, [
          invoiceId,
          status,
        ]);
        remaining -= apply;
      }
    });

    await this.audit.record({
      tenantId,
      actorId,
      action: options?.source === 'webhook' ? 'fees.checkout.webhook' : 'fees.checkout.verify',
      resource: `payment_intent:${intent.id}`,
      payload: { reference: input.reference, amountMinor: Number(intent.amount_minor) },
    });
    const refreshed = await ds.query(`SELECT * FROM payment_intents WHERE id = $1`, [intent.id]);
    return this.mapIntent(refreshed[0]);
  }

  async executePayrollPayouts(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: ExecutePayrollPayoutRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.payroll');
    if (!hasPermissionGrant(grants, PermissionKeys.PAYROLL_PAYOUTS_EXECUTE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (!isPaystackConfigured()) {
      return this.gates.denyUnbackedPayout();
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const runs = await ds.query(
      `SELECT id, branch_id, status FROM payroll_runs WHERE id = $1`,
      [input.runId],
    );
    if (!runs.length) {
      throw new NotFoundException('Payroll run not found');
    }
    if (!grantAllows(grants, PermissionKeys.PAYROLL_PAYOUTS_EXECUTE, 'branch', String(runs[0].branch_id))) {
      throw new ForbiddenException('Branch access denied');
    }
    if (runs[0].status !== 'approved') {
      throw new BadRequestException('Only approved payroll runs can be paid out');
    }

    const items = await ds.query(
      `
      SELECT id, staff_user_id, net_minor, bank_code, account_number, account_name, recipient_code
      FROM payroll_items WHERE run_id = $1
      `,
      [input.runId],
    );
    if (!items.length) {
      throw new BadRequestException('Payroll run has no items');
    }

    const results: Array<Record<string, unknown>> = [];
    for (const item of items) {
      if (!item.bank_code || !item.account_number || !item.account_name) {
        results.push({
          itemId: item.id,
          status: 'failed',
          error: 'Missing bank details on payroll item',
        });
        continue;
      }
      let recipientCode = item.recipient_code as string | null;
      if (!recipientCode) {
        const recipient = await this.paystack.createTransferRecipient({
          name: String(item.account_name),
          accountNumber: String(item.account_number),
          bankCode: String(item.bank_code),
        });
        recipientCode = recipient.recipientCode;
        await ds.query(`UPDATE payroll_items SET recipient_code = $2 WHERE id = $1`, [
          item.id,
          recipientCode,
        ]);
      }
      const reference = `pw_pay_${randomBytes(10).toString('hex')}`;
      const transfer = await this.paystack.initiateTransfer({
        amountMinor: Number(item.net_minor),
        recipientCode: String(recipientCode),
        reference,
        reason: `Payroll ${input.runId}`,
      });
      await this.indexPaymentReference(tenantId, reference, 'payout');
      const rows = await ds.query(
        `
        INSERT INTO payroll_payouts (
          run_id, item_id, provider, reference, amount_minor, currency, status,
          transfer_code, provider_ref, error_message, raw_json, created_by, completed_at
        )
        VALUES ($1,$2,'paystack',$3,$4,'NGN',$5,$6,$7,$8,$9::jsonb,$10,
          CASE WHEN $5 = 'success' THEN NOW() ELSE NULL END)
        RETURNING id, status, reference, transfer_code, error_message
        `,
        [
          input.runId,
          item.id,
          reference,
          item.net_minor,
          transfer.status,
          transfer.transferCode,
          transfer.transferCode,
          transfer.error ?? null,
          JSON.stringify(transfer.raw),
          actorId,
        ],
      );
      results.push({
        itemId: item.id,
        payoutId: rows[0].id,
        status: rows[0].status,
        reference: rows[0].reference,
        transferCode: rows[0].transfer_code,
        error: rows[0].error_message,
      });
    }

    await this.audit.record({
      tenantId,
      actorId,
      action: 'payroll.payout.execute',
      resource: `payroll:${input.runId}`,
      payload: { count: results.length },
    });
    return { runId: input.runId, results };
  }

  private intentInvoiceIds(intent: Record<string, unknown>): string[] {
    const raw = intent.invoice_ids_json;
    const parsed =
      typeof raw === 'string'
        ? (JSON.parse(raw) as unknown)
        : raw;
    if (Array.isArray(parsed) && parsed.length) {
      return parsed.map((value) => String(value));
    }
    if (intent.invoice_id) {
      return [String(intent.invoice_id)];
    }
    return [];
  }

  private async assertOnlineCheckoutEnabled(ds: {
    query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
  }) {
    const rows = await ds.query(
      `
      SELECT value_json
      FROM settings
      WHERE key = 'fees.online_checkout_enabled' AND scope_type = 'tenant' AND is_active
      ORDER BY updated_at DESC NULLS LAST
      LIMIT 1
      `,
    );
    if (!rows.length) {
      return;
    }
    const raw = rows[0].value_json;
    const disabled =
      raw === false ||
      raw === 'false' ||
      (typeof raw === 'object' &&
        raw !== null &&
        (raw as { value?: unknown }).value === false);
    if (disabled) {
      throw new ForbiddenException('Online checkout is disabled for this institution');
    }
  }

  private async assertFamilyCanVerifyIntent(
    ds: { query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>> },
    familyUserId: string,
    intent: Record<string, unknown>,
  ) {
    if (intent.initiated_by_family_user_id && String(intent.initiated_by_family_user_id) === familyUserId) {
      return;
    }
    const invoiceIds = this.intentInvoiceIds(intent);
    if (!invoiceIds.length) {
      throw new ForbiddenException('Payment intent is not linked to this family account');
    }
    const links = await ds.query(
      `
      SELECT 1
      FROM fee_invoices i
      INNER JOIN family_student_links l
        ON l.student_id = i.student_id
       AND l.family_user_id = $1
       AND l.verified_at IS NOT NULL
      WHERE i.id = ANY($2::uuid[])
      LIMIT 1
      `,
      [familyUserId, invoiceIds],
    );
    if (!links.length) {
      throw new ForbiddenException('Payment intent is not linked to this family account');
    }
  }

  private async resolvePaystackChannels(ds: {
    query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
  }): Promise<PaystackChannel[] | undefined> {
    const rows = await ds.query(
      `
      SELECT value_json
      FROM settings
      WHERE key = 'fees.paystack_channels' AND scope_type = 'tenant' AND is_active
      ORDER BY updated_at DESC NULLS LAST
      LIMIT 1
      `,
    );
    if (!rows.length) {
      return undefined;
    }
    return this.paystack.normalizeChannels(rows[0].value_json);
  }

  private async indexPaymentReference(
    tenantId: string,
    reference: string,
    kind: 'fee' | 'payout',
  ) {
    const ds = await this.controlDb.getDataSource();
    await ds.query(
      `
      INSERT INTO payment_reference_index (reference, tenant_id, kind)
      VALUES ($1, $2, $3)
      ON CONFLICT (reference) DO UPDATE
      SET tenant_id = EXCLUDED.tenant_id, kind = EXCLUDED.kind
      `,
      [reference, tenantId, kind],
    );
  }

  private mapIntent(row: Record<string, unknown>) {
    return {
      id: row.id,
      invoiceId: row.invoice_id,
      invoiceIds: this.intentInvoiceIds(row),
      reference: row.reference,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      status: row.status,
      authorizationUrl: row.authorization_url,
      accessCode: row.provider_ref ?? null,
      verifiedAt: row.verified_at ? new Date(row.verified_at as Date).toISOString() : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }
}
