import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import type { GrantTuple } from '@plentywise/authz';
import { PermissionKeys, resolveAccessibleScopeIds } from '@plentywise/authz';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

export interface CreateLetterInput {
  branchId?: string;
  letterType?: string;
  subject: string;
  bodyText: string;
  recipientName?: string;
  recipientRef?: string;
  status?: 'draft' | 'issued';
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly audit: TenantAuditService,
  ) {}

  async listLetters(tenantId: string, grants: GrantTuple[], branchId?: string) {
    const accessible = resolveAccessibleScopeIds(
      grants,
      PermissionKeys.DOCUMENTS_LETTERS_VIEW,
      'branch',
    );
    if (accessible !== 'all' && accessible.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (accessible !== 'all') {
      params.push(accessible);
      where.push(`(branch_id IS NULL OR branch_id = ANY($${params.length}::uuid[]))`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`branch_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT id, branch_id, letter_number, letter_type, subject, body_text, recipient_name,
             recipient_ref, status, qr_payload, issued_on::text, created_at
      FROM school_letters
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY created_at DESC
      LIMIT 200
      `,
      params,
    );
    return Promise.all(rows.map((row: Record<string, unknown>) => this.toLetter(row)));
  }

  async createLetter(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateLetterInput,
  ) {
    void grants;
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const letterNumber = `LTR-${new Date().getFullYear()}-${randomBytes(3).toString('hex').toUpperCase()}`;
    const verifyToken = randomBytes(16).toString('hex');
    const qrPayload = `plentywise:letter:${tenantId}:${letterNumber}:${verifyToken}`;
    const rows = await ds.query(
      `
      INSERT INTO school_letters (
        branch_id, letter_number, letter_type, subject, body_text, recipient_name,
        recipient_ref, status, qr_payload, issued_on, created_by
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_DATE, $10)
      RETURNING id, branch_id, letter_number, letter_type, subject, body_text, recipient_name,
                recipient_ref, status, qr_payload, issued_on::text, created_at
      `,
      [
        input.branchId ?? null,
        letterNumber,
        input.letterType ?? 'general',
        input.subject,
        input.bodyText,
        input.recipientName ?? null,
        input.recipientRef ?? null,
        input.status ?? 'issued',
        qrPayload,
        actorId,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'documents.letter.create',
      resource: `letter:${rows[0].id}`,
      payload: { letterNumber, subject: input.subject },
    });
    return this.toLetter(rows[0]);
  }

  async getLetter(tenantId: string, letterId: string) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, letter_number, letter_type, subject, body_text, recipient_name,
             recipient_ref, status, qr_payload, issued_on::text, created_at
      FROM school_letters
      WHERE id = $1::uuid
      `,
      [letterId],
    );
    if (!rows[0]) {
      throw new NotFoundException('Letter not found');
    }
    return this.toLetter(rows[0]);
  }

  async previewDocument(
    tenantId: string,
    kind: 'letter' | 'receipt' | 'invoice',
    sample?: {
      title?: string;
      body?: string;
      amountMinor?: number;
      documents?: Partial<{
        letterHeader: string;
        letterFooter: string;
        receiptTitle: string;
        invoiceTitle: string;
        showQrOnLetters: boolean;
        showQrOnReceipts: boolean;
        showQrOnInvoices: boolean;
      }>;
      schoolName?: string;
      themePrimary?: string;
    },
  ) {
    const stored = await this.loadDocumentBranding(tenantId);
    const branding = {
      letterHeader: sample?.documents?.letterHeader ?? stored.letterHeader,
      letterFooter: sample?.documents?.letterFooter ?? stored.letterFooter,
      receiptTitle: sample?.documents?.receiptTitle ?? stored.receiptTitle,
      invoiceTitle: sample?.documents?.invoiceTitle ?? stored.invoiceTitle,
      showQrOnLetters: sample?.documents?.showQrOnLetters ?? stored.showQrOnLetters,
      showQrOnReceipts: sample?.documents?.showQrOnReceipts ?? stored.showQrOnReceipts,
      showQrOnInvoices: sample?.documents?.showQrOnInvoices ?? stored.showQrOnInvoices,
      themePrimary: sample?.themePrimary ?? stored.themePrimary,
    };
    const schoolName = sample?.schoolName?.trim() || (await this.schoolName(tenantId));
    const verifyId = `preview-${kind}-${randomBytes(4).toString('hex')}`;
    const qrPayload = `plentywise:${kind}:preview:${tenantId}:${verifyId}`;
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      width: 160,
      color: { dark: branding.themePrimary || '#0f3d21', light: '#ffffff' },
    });

    const header = branding.letterHeader
      .replaceAll('{{schoolName}}', schoolName)
      .replaceAll('{{branchName}}', 'Main Campus')
      .replaceAll('{{address}}', 'School Address');

    if (kind === 'letter') {
      return {
        kind,
        title: sample?.title ?? 'Offer Of Admission',
        header,
        body:
          sample?.body ??
          'This letter confirms the offer of admission for the 2025/2026 academic session. Reporting date and fee schedule will follow under separate cover.',
        footer: branding.letterFooter,
        qrDataUrl: branding.showQrOnLetters !== false ? qrDataUrl : null,
        qrPayload,
        themePrimary: branding.themePrimary,
      };
    }
    if (kind === 'receipt') {
      return {
        kind,
        title: branding.receiptTitle,
        header,
        body: sample?.body ?? 'Payment received for Second Term tuition.',
        amountMinor: sample?.amountMinor ?? 8500000,
        footer: branding.letterFooter,
        qrDataUrl: branding.showQrOnReceipts !== false ? qrDataUrl : null,
        qrPayload,
        themePrimary: branding.themePrimary,
      };
    }
    return {
      kind,
      title: branding.invoiceTitle,
      header,
      body: sample?.body ?? 'Second Term 2025/2026 tuition invoice.',
      amountMinor: sample?.amountMinor ?? 8500000,
      footer: branding.letterFooter,
      qrDataUrl: branding.showQrOnInvoices !== false ? qrDataUrl : null,
      qrPayload,
      themePrimary: branding.themePrimary,
    };
  }

  private async toLetter(row: Record<string, unknown>) {
    const qrPayload = String(row.qr_payload);
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      width: 180,
      color: { dark: '#0f3d21', light: '#ffffff' },
    });
    return {
      id: row.id as string,
      branchId: (row.branch_id as string | null) ?? null,
      letterNumber: row.letter_number as string,
      letterType: row.letter_type as string,
      subject: row.subject as string,
      bodyText: row.body_text as string,
      recipientName: (row.recipient_name as string | null) ?? null,
      recipientRef: (row.recipient_ref as string | null) ?? null,
      status: row.status as string,
      qrPayload,
      qrDataUrl,
      issuedOn: row.issued_on as string,
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }

  private async loadDocumentBranding(tenantId: string) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{ key: string; value_json: unknown }> = await ds.query(
      `
      SELECT key, value_json
      FROM settings
      WHERE is_active AND scope_type = 'tenant'
        AND key IN ('branding.documents', 'branding.theme')
      `,
    );
    const docs = (rows.find((r) => r.key === 'branding.documents')?.value_json ?? {}) as Record<
      string,
      unknown
    >;
    const theme = (rows.find((r) => r.key === 'branding.theme')?.value_json ?? {}) as Record<
      string,
      unknown
    >;
    return {
      letterHeader: String(docs.letterHeader ?? '{{schoolName}}\n{{branchName}}\n{{address}}'),
      letterFooter: String(docs.letterFooter ?? 'Generated by Plentywise · Verify with QR code'),
      receiptTitle: String(docs.receiptTitle ?? 'Official Fee Receipt'),
      invoiceTitle: String(docs.invoiceTitle ?? 'Fee Invoice'),
      showQrOnLetters: docs.showQrOnLetters !== false,
      showQrOnReceipts: docs.showQrOnReceipts !== false,
      showQrOnInvoices: docs.showQrOnInvoices !== false,
      themePrimary: String(theme.primary ?? theme.green ?? '#155c36'),
    };
  }

  private async schoolName(tenantId: string): Promise<string> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{ value_json: unknown }> = await ds.query(
      `
      SELECT value_json FROM settings
      WHERE key = 'branding.display_name' AND scope_type = 'tenant' AND is_active
      LIMIT 1
      `,
    );
    const raw = rows[0]?.value_json;
    if (typeof raw === 'string' && raw.trim()) {
      return raw.replace(/^"|"$/g, '');
    }
    return 'School';
  }
}
