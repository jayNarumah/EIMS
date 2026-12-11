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
  VerifyFeeCheckoutRequest,
} from '@plentywise/contracts';
import { randomBytes } from 'node:crypto';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { DomainGatesService } from '../security/domain-gates.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import { isPaystackConfigured } from './ecms-payment-keys';
import { PaystackClient } from './paystack.client';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
    private readonly paystack: PaystackClient,
    private readonly gates: DomainGatesService,
  ) {}

  publicConfig() {
    return this.paystack.getPublicConfig();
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
    const init = await this.paystack.initializeTransaction({
      email: input.payerEmail,
      amountMinor: outstanding,
      reference,
      callbackUrl: input.callbackUrl,
      metadata: {
        tenantId,
        invoiceId: input.invoiceId,
        branchId: invoice.branch_id,
      },
    });
    if (!init.authorizationUrl) {
      throw new BadRequestException('Paystack did not return an authorization URL');
    }

    const rows = await ds.query(
      `
      INSERT INTO payment_intents (
        invoice_id, branch_id, provider, reference, amount_minor, currency, status,
        authorization_url, provider_ref, payer_email,
        initiated_by_family_user_id, initiated_by_staff_id, raw_json
      )
      VALUES ($1,$2,'paystack',$3,$4,$5,'initialized',$6,$7,$8,$9,$10,$11::jsonb)
      RETURNING id, reference, authorization_url, amount_minor, currency, status, created_at
      `,
      [
        input.invoiceId,
        invoice.branch_id,
        reference,
        outstanding,
        invoice.currency,
        init.authorizationUrl,
        init.accessCode,
        input.payerEmail,
        actor.familyUserId ?? null,
        actor.staffId ?? null,
        JSON.stringify(init.raw),
      ],
    );
    await this.audit.record({
      tenantId,
      actorId: actor.staffId ?? actor.familyUserId ?? null,
      action: 'fees.checkout.initiate',
      resource: `payment_intent:${rows[0].id}`,
      payload: { invoiceId: input.invoiceId, amountMinor: outstanding },
    });
    return {
      id: rows[0].id,
      reference: rows[0].reference,
      authorizationUrl: rows[0].authorization_url,
      amountMinor: Number(rows[0].amount_minor),
      currency: rows[0].currency,
      status: rows[0].status,
      publicKey: this.paystack.getPublicConfig().publicKey,
      createdAt: new Date(rows[0].created_at).toISOString(),
    };
  }

  async verifyFeeCheckout(
    tenantId: string,
    actorId: string | null,
    grants: GrantTuple[] | null,
    input: VerifyFeeCheckoutRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    if (grants && !hasPermissionGrant(grants, PermissionKeys.FEES_CHECKOUT_VERIFY)) {
      // Family verify uses linked invoice path without this permission.
      if (!hasPermissionGrant(grants, PermissionKeys.FEES_CHECKOUT_INITIATE)) {
        throw new ForbiddenException('Insufficient permissions');
      }
    }
    if (!isPaystackConfigured()) {
      throw new ForbiddenException('Payment provider is not configured');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const intents = await ds.query(
      `SELECT * FROM payment_intents WHERE reference = $1`,
      [input.reference],
    );
    if (!intents.length) {
      throw new NotFoundException('Payment intent not found');
    }
    const intent = intents[0];
    if (intent.status === 'success') {
      return this.mapIntent(intent);
    }

    const verified = await this.paystack.verifyTransaction(input.reference);
    if (verified.status !== 'success') {
      await ds.query(
        `UPDATE payment_intents SET status = $2, raw_json = $3::jsonb WHERE id = $1`,
        [intent.id, verified.status === 'pending' ? 'pending' : 'failed', JSON.stringify(verified.raw)],
      );
      throw new BadRequestException(`Payment not successful (${verified.status})`);
    }
    if (verified.amountMinor < Number(intent.amount_minor)) {
      throw new BadRequestException('Verified amount is less than checkout amount');
    }

    await ds.transaction(async (manager) => {
      await manager.query(
        `
        UPDATE payment_intents
        SET status = 'success', verified_at = NOW(), raw_json = $2::jsonb
        WHERE id = $1
        `,
        [intent.id, JSON.stringify(verified.raw)],
      );
      await manager.query(
        `
        INSERT INTO fee_payments (invoice_id, branch_id, amount_minor, currency, paid_at, method)
        VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()), 'paystack')
        `,
        [
          intent.invoice_id,
          intent.branch_id,
          intent.amount_minor,
          intent.currency,
          verified.paidAt,
        ],
      );
      const paid = await manager.query(
        `SELECT COALESCE(SUM(amount_minor),0)::text AS paid FROM fee_payments WHERE invoice_id = $1`,
        [intent.invoice_id],
      );
      const invoices = await manager.query(
        `SELECT amount_minor FROM fee_invoices WHERE id = $1`,
        [intent.invoice_id],
      );
      const paidMinor = Number(paid[0].paid);
      const invoiceAmount = Number(invoices[0].amount_minor);
      const status =
        paidMinor <= 0 ? 'open' : paidMinor >= invoiceAmount ? 'paid' : 'partial';
      await manager.query(`UPDATE fee_invoices SET status = $2 WHERE id = $1`, [
        intent.invoice_id,
        status,
      ]);
    });

    await this.audit.record({
      tenantId,
      actorId,
      action: 'fees.checkout.verify',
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

  private mapIntent(row: Record<string, unknown>) {
    return {
      id: row.id,
      invoiceId: row.invoice_id,
      reference: row.reference,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      status: row.status,
      authorizationUrl: row.authorization_url,
      verifiedAt: row.verified_at ? new Date(row.verified_at as Date).toISOString() : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }
}
