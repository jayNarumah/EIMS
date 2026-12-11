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
  resolveAccessibleScopeIds,
  type GrantTuple,
} from '@plentywise/authz';
import type {
  CreateExpenseClaimRequest,
  CreateFeeInvoiceRequest,
  CreateFeeStructureRequest,
  CreateGeofenceZoneRequest,
  CreateJournalEntryRequest,
  CreatePayrollRunRequest,
  RecordAttendanceEventRequest,
  RecordFeePaymentRequest,
  RecordInventoryMovementRequest,
  UpsertInventoryItemRequest,
} from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

@Injectable()
export class OperationsService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
  ) {}

  async recordAttendance(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: RecordAttendanceEventRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.attendance');
    this.assertBranch(
      grants,
      PermissionKeys.ATTENDANCE_STUDENTS_RECORD,
      input.branchId,
    );
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const withinGeofence = await this.evaluateGeofence(
      ds,
      input.branchId,
      input.latitude,
      input.longitude,
    );
    if (withinGeofence === false) {
      throw new ForbiddenException('Attendance location is outside configured geofence');
    }
    const rows = await ds.query(
      `
      INSERT INTO attendance_events (
        branch_id, subject_type, subject_id, event_type, occurred_at,
        latitude, longitude, within_geofence, recorded_by
      )
      VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()), $6, $7, $8, $9)
      RETURNING id, branch_id, subject_type, subject_id, event_type, occurred_at,
                within_geofence, created_at
      `,
      [
        input.branchId,
        input.subjectType,
        input.subjectId,
        input.eventType,
        input.occurredAt ?? null,
        input.latitude ?? null,
        input.longitude ?? null,
        withinGeofence,
        actorId,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'attendance.record',
      resource: `attendance:${rows[0].id}`,
      payload: {
        eventType: input.eventType,
        branchId: input.branchId,
        withinGeofence,
      },
    });
    return this.mapAttendance(rows[0]);
  }

  async listGeofenceZones(
    tenantId: string,
    grants: GrantTuple[],
    branchId?: string,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.attendance');
    const scope = this.listScope(grants, PermissionKeys.ATTENDANCE_ZONES_CONFIGURE, branchId);
    if (scope !== 'all' && scope.length === 0) {
      const viewScope = this.listScope(grants, PermissionKeys.ATTENDANCE_RECORDS_VIEW, branchId);
      if (viewScope !== 'all' && viewScope.length === 0) {
        throw new ForbiddenException('Branch access denied');
      }
      return this.queryGeofenceZones(tenantId, viewScope);
    }
    return this.queryGeofenceZones(tenantId, scope);
  }

  async createGeofenceZone(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateGeofenceZoneRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.attendance');
    this.assertBranch(grants, PermissionKeys.ATTENDANCE_ZONES_CONFIGURE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO attendance_geofence_zones (
        branch_id, name, latitude, longitude, radius_meters, active
      )
      VALUES ($1, $2, $3, $4, $5, TRUE)
      RETURNING id, branch_id, name, latitude, longitude, radius_meters, active
      `,
      [input.branchId, input.name, input.latitude, input.longitude, input.radiusMeters],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'attendance.geofence.create',
      resource: `geofence:${rows[0].id}`,
      payload: { branchId: input.branchId, radiusMeters: input.radiusMeters },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      name: rows[0].name,
      latitude: Number(rows[0].latitude),
      longitude: Number(rows[0].longitude),
      radiusMeters: Number(rows[0].radius_meters),
      active: Boolean(rows[0].active),
    };
  }

  async listFeeInvoices(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    const scope = this.listScope(grants, PermissionKeys.FEES_INVOICES_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, student_id, invoice_number, description, amount_minor, currency,
             status, issued_on::text, due_on::text
      FROM fee_invoices
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY issued_on DESC
      LIMIT 200
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => this.mapInvoice(row));
  }

  async listFeeStructures(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    const scope = this.listScope(grants, PermissionKeys.FEES_STRUCTURES_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, code, name, amount_minor, currency, frequency, active, created_at
      FROM fee_structures
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY name
      LIMIT 200
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      code: row.code,
      name: row.name,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      frequency: row.frequency,
      active: Boolean(row.active),
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async createFeeStructure(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateFeeStructureRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    this.assertBranch(grants, PermissionKeys.FEES_STRUCTURES_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO fee_structures (branch_id, code, name, amount_minor, currency, frequency)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, branch_id, code, name, amount_minor, currency, frequency, active, created_at
      `,
      [
        input.branchId,
        input.code,
        input.name,
        input.amountMinor,
        input.currency,
        input.frequency,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'fees.structure.create',
      resource: `fee_structure:${rows[0].id}`,
      payload: { amountMinor: input.amountMinor, code: input.code },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      code: rows[0].code,
      name: rows[0].name,
      amountMinor: Number(rows[0].amount_minor),
      currency: rows[0].currency,
      frequency: rows[0].frequency,
      active: Boolean(rows[0].active),
      createdAt: new Date(rows[0].created_at).toISOString(),
    };
  }

  async listExpenseClaims(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.expenses');
    const scope = this.listScope(grants, PermissionKeys.EXPENSES_CLAIMS_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, submitted_by, description, amount_minor, currency, status,
             approved_by, approved_at, created_at
      FROM expense_claims
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY created_at DESC
      LIMIT 200
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      submittedBy: row.submitted_by,
      description: row.description,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      status: row.status,
      approvedBy: row.approved_by,
      approvedAt: row.approved_at
        ? new Date(row.approved_at as Date).toISOString()
        : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async createExpenseClaim(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateExpenseClaimRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.expenses');
    this.assertBranch(grants, PermissionKeys.EXPENSES_CLAIMS_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO expense_claims (
        branch_id, submitted_by, description, amount_minor, currency, status
      )
      VALUES ($1, $2, $3, $4, $5, 'submitted')
      RETURNING id, branch_id, submitted_by, description, amount_minor, currency, status, created_at
      `,
      [input.branchId, actorId, input.description, input.amountMinor, input.currency],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'expenses.claim.create',
      resource: `expense:${rows[0].id}`,
      payload: { amountMinor: input.amountMinor },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      submittedBy: rows[0].submitted_by,
      description: rows[0].description,
      amountMinor: Number(rows[0].amount_minor),
      currency: rows[0].currency,
      status: rows[0].status,
      createdAt: new Date(rows[0].created_at).toISOString(),
    };
  }

  async approveExpenseClaim(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    claimId: string,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.expenses');
    if (!hasPermissionGrant(grants, PermissionKeys.EXPENSES_CLAIMS_APPROVE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const existing = await ds.query(
      `SELECT id, branch_id, submitted_by, status FROM expense_claims WHERE id = $1`,
      [claimId],
    );
    if (!existing.length) {
      throw new NotFoundException('Expense claim not found');
    }
    this.assertBranch(
      grants,
      PermissionKeys.EXPENSES_CLAIMS_APPROVE,
      String(existing[0].branch_id),
    );
    if (String(existing[0].submitted_by) === actorId) {
      throw new ForbiddenException('Maker cannot approve their own expense claim');
    }
    if (existing[0].status !== 'submitted') {
      throw new BadRequestException('Only submitted claims can be approved');
    }
    const rows = await ds.query(
      `
      UPDATE expense_claims
      SET status = 'approved', approved_by = $2, approved_at = NOW()
      WHERE id = $1
      RETURNING id, branch_id, description, amount_minor, currency, status, approved_by, approved_at
      `,
      [claimId, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'expenses.claim.approve',
      resource: `expense:${claimId}`,
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      description: rows[0].description,
      amountMinor: Number(rows[0].amount_minor),
      currency: rows[0].currency,
      status: rows[0].status,
      approvedBy: rows[0].approved_by,
      approvedAt: new Date(rows[0].approved_at).toISOString(),
    };
  }

  async listPayrollRuns(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.payroll');
    const scope = this.listScope(grants, PermissionKeys.PAYROLL_RUNS_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, period_label, status, total_gross_minor, total_net_minor, currency, created_at
      FROM payroll_runs
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY created_at DESC
      LIMIT 100
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      periodLabel: row.period_label,
      status: row.status,
      totalGrossMinor: Number(row.total_gross_minor),
      totalNetMinor: Number(row.total_net_minor),
      currency: row.currency,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async listInventoryItems(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    const scope = this.listScope(grants, PermissionKeys.OPS_INVENTORY_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, sku, name, quantity_on_hand
      FROM ops_inventory_items
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY name
      LIMIT 200
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      sku: row.sku,
      name: row.name,
      quantityOnHand: Number(row.quantity_on_hand),
    }));
  }

  async listAttendanceEvents(
    tenantId: string,
    grants: GrantTuple[],
    branchId?: string,
    filters?: { subjectId?: string; subjectType?: string },
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.attendance');
    const scope = this.listScope(grants, PermissionKeys.ATTENDANCE_RECORDS_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    if (filters?.subjectId) {
      params.push(filters.subjectId);
      where.push(`subject_id = $${params.length}`);
    }
    if (filters?.subjectType) {
      params.push(filters.subjectType);
      where.push(`subject_type = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT id, branch_id, subject_type, subject_id, event_type, occurred_at, within_geofence
      FROM attendance_events
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY occurred_at DESC
      LIMIT 100
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => this.mapAttendance(row));
  }

  async createFeeInvoice(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateFeeInvoiceRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    this.assertBranch(grants, PermissionKeys.FEES_INVOICES_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    if (input.studentId) {
      const students = await ds.query(
        `SELECT id, home_branch_id FROM students WHERE id = $1`,
        [input.studentId],
      );
      if (!students.length) {
        throw new NotFoundException('Student not found');
      }
      if (String(students[0].home_branch_id) !== input.branchId) {
        throw new ForbiddenException('Student does not belong to invoice branch');
      }
    }
    const rows = await ds.query(
      `
      INSERT INTO fee_invoices (
        branch_id, student_id, invoice_number, description, amount_minor, currency, issued_on, due_on
      )
      VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::date, CURRENT_DATE), $8::date)
      RETURNING id, branch_id, student_id, invoice_number, description, amount_minor, currency,
                status, issued_on, due_on, created_at
      `,
      [
        input.branchId,
        input.studentId ?? null,
        input.invoiceNumber,
        input.description,
        input.amountMinor,
        input.currency,
        input.issuedOn ?? null,
        input.dueOn ?? null,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'fees.invoice.create',
      resource: `fee_invoice:${rows[0].id}`,
      payload: { amountMinor: input.amountMinor, branchId: input.branchId },
    });
    return this.mapInvoice(rows[0]);
  }

  async recordFeePayment(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: RecordFeePaymentRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    if (
      !hasPermissionGrant(grants, PermissionKeys.FEES_PAYMENTS_RECORD) &&
      !hasPermissionGrant(grants, PermissionKeys.FEES_INVOICES_MANAGE)
    ) {
      throw new ForbiddenException('Insufficient permissions');
    }
    this.assertBranch(
      grants,
      hasPermissionGrant(grants, PermissionKeys.FEES_PAYMENTS_RECORD)
        ? PermissionKeys.FEES_PAYMENTS_RECORD
        : PermissionKeys.FEES_INVOICES_MANAGE,
      input.branchId,
    );
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const invoices = await ds.query(
      `SELECT id, branch_id, amount_minor, status FROM fee_invoices WHERE id = $1`,
      [input.invoiceId],
    );
    if (!invoices.length) {
      throw new NotFoundException('Invoice not found');
    }
    if (String(invoices[0].branch_id) !== input.branchId) {
      throw new ForbiddenException('Payment branch must match invoice branch');
    }
    if (invoices[0].status === 'void') {
      throw new BadRequestException('Cannot pay a void invoice');
    }
    const rows = await ds.query(
      `
      INSERT INTO fee_payments (invoice_id, branch_id, amount_minor, currency, paid_at, method)
      VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()), $6)
      RETURNING id, invoice_id, branch_id, amount_minor, currency, paid_at, method, created_at
      `,
      [
        input.invoiceId,
        input.branchId,
        input.amountMinor,
        input.currency,
        input.paidAt ?? null,
        input.method,
      ],
    );
    const paid = await ds.query(
      `SELECT COALESCE(SUM(amount_minor),0)::text AS paid FROM fee_payments WHERE invoice_id = $1`,
      [input.invoiceId],
    );
    const paidMinor = Number(paid[0]?.paid ?? 0);
    const invoiceAmount = Number(invoices[0].amount_minor);
    const status =
      paidMinor <= 0 ? 'open' : paidMinor >= invoiceAmount ? 'paid' : 'partial';
    await ds.query(`UPDATE fee_invoices SET status = $2 WHERE id = $1`, [input.invoiceId, status]);
    await this.audit.record({
      tenantId,
      actorId,
      action: 'fees.payment.record',
      resource: `fee_payment:${rows[0].id}`,
      payload: { amountMinor: input.amountMinor, invoiceId: input.invoiceId },
    });
    return {
      id: rows[0].id,
      invoiceId: rows[0].invoice_id,
      branchId: rows[0].branch_id,
      amountMinor: Number(rows[0].amount_minor),
      currency: rows[0].currency,
      paidAt: new Date(rows[0].paid_at).toISOString(),
      method: rows[0].method,
      invoiceStatus: status,
    };
  }

  async listJournalEntries(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.accounting');
    const scope = this.listScope(grants, PermissionKeys.ACCOUNTING_JOURNALS_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT e.id, e.branch_id, e.entry_number, e.memo, e.posted_on::text, e.created_at,
             COALESCE(SUM(l.debit_minor),0)::text AS debit_minor,
             COALESCE(SUM(l.credit_minor),0)::text AS credit_minor
      FROM gl_journal_entries e
      LEFT JOIN gl_journal_lines l ON l.entry_id = e.id
      ${scope === 'all' ? '' : 'WHERE e.branch_id = ANY($1::uuid[])'}
      GROUP BY e.id
      ORDER BY e.posted_on DESC, e.created_at DESC
      LIMIT 100
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      entryNumber: row.entry_number,
      memo: row.memo,
      postedOn: String(row.posted_on).slice(0, 10),
      debitMinor: Number(row.debit_minor),
      creditMinor: Number(row.credit_minor),
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async createJournalEntry(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateJournalEntryRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.accounting');
    this.assertBranch(grants, PermissionKeys.ACCOUNTING_JOURNALS_MANAGE, input.branchId);
    const debit = input.lines.reduce((sum, line) => sum + (line.debitMinor ?? 0), 0);
    const credit = input.lines.reduce((sum, line) => sum + (line.creditMinor ?? 0), 0);
    if (debit !== credit || debit <= 0) {
      throw new BadRequestException('Journal entry must balance with positive totals');
    }
    for (const line of input.lines) {
      const d = line.debitMinor ?? 0;
      const c = line.creditMinor ?? 0;
      if ((d > 0 && c > 0) || (d === 0 && c === 0)) {
        throw new BadRequestException('Each journal line needs either debit or credit');
      }
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const entryRows = await ds.query(
      `
      INSERT INTO gl_journal_entries (branch_id, entry_number, memo, posted_on, created_by)
      VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5)
      RETURNING id, branch_id, entry_number, memo, posted_on, created_at
      `,
      [
        input.branchId,
        input.entryNumber,
        input.memo ?? null,
        input.postedOn ?? null,
        actorId,
      ],
    );
    const entryId = entryRows[0].id as string;
    for (const line of input.lines) {
      const accounts = await ds.query(`SELECT id FROM gl_accounts WHERE code = $1`, [
        line.accountCode,
      ]);
      if (!accounts.length) {
        throw new BadRequestException(`Unknown account code ${line.accountCode}`);
      }
      await ds.query(
        `
        INSERT INTO gl_journal_lines (entry_id, account_id, debit_minor, credit_minor)
        VALUES ($1, $2, $3, $4)
        `,
        [entryId, accounts[0].id, line.debitMinor ?? 0, line.creditMinor ?? 0],
      );
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: 'accounting.journal.create',
      resource: `journal:${entryId}`,
      payload: { debitMinor: debit, creditMinor: credit, branchId: input.branchId },
    });
    return {
      id: entryId,
      branchId: entryRows[0].branch_id,
      entryNumber: entryRows[0].entry_number,
      memo: entryRows[0].memo,
      postedOn: String(entryRows[0].posted_on).slice(0, 10),
      debitMinor: debit,
      creditMinor: credit,
      balanced: true,
    };
  }

  async createPayrollRun(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreatePayrollRunRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.payroll');
    this.assertBranch(grants, PermissionKeys.PAYROLL_RUNS_MANAGE, input.branchId);
    const gross = input.items.reduce((sum, item) => sum + item.grossMinor, 0);
    const net = input.items.reduce((sum, item) => sum + item.netMinor, 0);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    for (const item of input.items) {
      const staff = await ds.query(
        `SELECT id, home_branch_id FROM staff_users WHERE id = $1`,
        [item.staffUserId],
      );
      if (!staff.length) {
        throw new NotFoundException(`Staff not found: ${item.staffUserId}`);
      }
      if (staff[0].home_branch_id && String(staff[0].home_branch_id) !== input.branchId) {
        throw new ForbiddenException('Payroll item staff must belong to run branch');
      }
    }
    const runs = await ds.query(
      `
      INSERT INTO payroll_runs (
        branch_id, period_label, status, total_gross_minor, total_net_minor, currency
      )
      VALUES ($1, $2, 'draft', $3, $4, $5)
      RETURNING id, branch_id, period_label, status, total_gross_minor, total_net_minor, currency, created_at
      `,
      [input.branchId, input.periodLabel, gross, net, input.currency],
    );
    for (const item of input.items) {
      await ds.query(
        `
        INSERT INTO payroll_items (run_id, staff_user_id, gross_minor, net_minor)
        VALUES ($1, $2, $3, $4)
        `,
        [runs[0].id, item.staffUserId, item.grossMinor, item.netMinor],
      );
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: 'payroll.run.create',
      resource: `payroll:${runs[0].id}`,
      payload: { grossMinor: gross, netMinor: net, branchId: input.branchId },
    });
    return {
      id: runs[0].id,
      branchId: runs[0].branch_id,
      periodLabel: runs[0].period_label,
      status: runs[0].status,
      totalGrossMinor: Number(runs[0].total_gross_minor),
      totalNetMinor: Number(runs[0].total_net_minor),
      currency: runs[0].currency,
      itemCount: input.items.length,
    };
  }

  /** INV-12: maker-checker — approver must hold payroll.runs.approve and must not be the creator. */
  async approvePayrollRun(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    runId: string,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.payroll');
    if (!hasPermissionGrant(grants, PermissionKeys.PAYROLL_RUNS_APPROVE)) {
      throw new ForbiddenException('Payroll approval permission required');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const runs = await ds.query(
      `
      SELECT id, branch_id, status
      FROM payroll_runs
      WHERE id = $1
      `,
      [runId],
    );
    if (!runs.length) {
      throw new NotFoundException('Payroll run not found');
    }
    this.assertBranch(grants, PermissionKeys.PAYROLL_RUNS_APPROVE, String(runs[0].branch_id));
    if (runs[0].status !== 'draft') {
      throw new BadRequestException('Only draft payroll runs can be approved');
    }
    const auditRows = await ds.query(
      `
      SELECT actor_id FROM audit_logs
      WHERE action = 'payroll.run.create' AND resource = $1
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [`payroll:${runId}`],
    );
    if (auditRows[0]?.actor_id && String(auditRows[0].actor_id) === actorId) {
      throw new ForbiddenException('Maker cannot approve their own payroll run');
    }
    await ds.query(
      `
      UPDATE payroll_runs
      SET status = 'approved', approved_at = NOW()
      WHERE id = $1
      `,
      [runId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'payroll.run.approve',
      resource: `payroll:${runId}`,
      payload: { previousStatus: 'draft' },
    });
    return { id: runId, status: 'approved' as const };
  }

  async upsertInventoryItem(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: UpsertInventoryItemRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    this.assertBranch(grants, PermissionKeys.OPS_INVENTORY_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO ops_inventory_items (branch_id, sku, name, quantity_on_hand)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (branch_id, sku) DO UPDATE
        SET name = EXCLUDED.name,
            quantity_on_hand = EXCLUDED.quantity_on_hand
      RETURNING id, branch_id, sku, name, quantity_on_hand, created_at
      `,
      [input.branchId, input.sku, input.name, input.quantityOnHand],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.inventory.upsert',
      resource: `inventory:${rows[0].id}`,
      payload: { sku: input.sku, quantityOnHand: input.quantityOnHand },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      sku: rows[0].sku,
      name: rows[0].name,
      quantityOnHand: Number(rows[0].quantity_on_hand),
    };
  }

  async recordInventoryMovement(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: RecordInventoryMovementRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    this.assertBranch(grants, PermissionKeys.OPS_INVENTORY_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const items = await ds.query(
      `SELECT id, quantity_on_hand FROM ops_inventory_items WHERE id = $1 AND branch_id = $2`,
      [input.itemId, input.branchId],
    );
    if (!items.length) {
      throw new NotFoundException('Inventory item not found');
    }
    const current = Number(items[0].quantity_on_hand);
    let next = current;
    if (input.movementType === 'in') {
      next = current + Math.abs(input.quantity);
    } else if (input.movementType === 'out') {
      next = current - Math.abs(input.quantity);
    } else {
      next = current + input.quantity;
    }
    if (next < 0) {
      throw new BadRequestException('Insufficient stock for movement');
    }
    await ds.query(`UPDATE ops_inventory_items SET quantity_on_hand = $2 WHERE id = $1`, [
      input.itemId,
      next,
    ]);
    const rows = await ds.query(
      `
      INSERT INTO ops_inventory_movements (item_id, branch_id, movement_type, quantity)
      VALUES ($1, $2, $3, $4)
      RETURNING id, item_id, branch_id, movement_type, quantity, occurred_at
      `,
      [input.itemId, input.branchId, input.movementType, input.quantity],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.inventory.move',
      resource: `inventory_movement:${rows[0].id}`,
      payload: { movementType: input.movementType, quantity: input.quantity },
    });
    return {
      id: rows[0].id,
      itemId: rows[0].item_id,
      branchId: rows[0].branch_id,
      movementType: rows[0].movement_type,
      quantity: Number(rows[0].quantity),
      quantityOnHand: next,
      occurredAt: new Date(rows[0].occurred_at).toISOString(),
    };
  }

  /**
   * INV-08: server-side geofence.
   * - Setting off → withinGeofence null (location optional).
   * - Setting on without zones → reject if location required path has coords missing; allow record with null when no zones.
   * - Setting on with zones → require coords and match at least one active zone.
   */
  private async evaluateGeofence(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    branchId: string,
    latitude?: number,
    longitude?: number,
  ): Promise<boolean | null> {
    const settings = (await ds.query(
      `
      SELECT value_json
      FROM settings
      WHERE key = 'attendance.geofence.enabled' AND scope_type = 'tenant' AND is_active
      ORDER BY updated_at DESC
      LIMIT 1
      `,
    )) as Array<{ value_json: unknown }>;
    const raw = settings[0]?.value_json;
    const enabled =
      raw === true ||
      raw === 'true' ||
      (typeof raw === 'object' &&
        raw !== null &&
        (raw as { value?: unknown }).value === true);
    if (!enabled) {
      return null;
    }
    const zones = (await ds.query(
      `
      SELECT latitude, longitude, radius_meters
      FROM attendance_geofence_zones
      WHERE branch_id = $1 AND active = TRUE
      `,
      [branchId],
    )) as Array<{ latitude: string; longitude: string; radius_meters: number }>;
    if (!zones.length) {
      return null;
    }
    if (latitude == null || longitude == null) {
      throw new BadRequestException('Latitude and longitude are required when geofencing is enabled');
    }
    return zones.some((zone) =>
      this.distanceMeters(latitude, longitude, Number(zone.latitude), Number(zone.longitude)) <=
      Number(zone.radius_meters),
    );
  }

  private distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const earth = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * earth * Math.asin(Math.sqrt(a));
  }

  private listScope(
    grants: GrantTuple[],
    permission: string,
    branchId?: string,
  ): 'all' | string[] {
    if (!hasPermissionGrant(grants, permission)) {
      return [];
    }
    if (branchId) {
      if (!grantAllows(grants, permission, 'branch', branchId)) {
        return [];
      }
      return [branchId];
    }
    return resolveAccessibleScopeIds(grants, permission, 'branch');
  }

  private async queryGeofenceZones(tenantId: string, scope: 'all' | string[]) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, name, latitude, longitude, radius_meters, active
      FROM attendance_geofence_zones
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY name
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      name: row.name,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      radiusMeters: Number(row.radius_meters),
      active: Boolean(row.active),
    }));
  }

  private assertBranch(grants: GrantTuple[], permission: string, branchId: string) {
    if (!hasPermissionGrant(grants, permission)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (!grantAllows(grants, permission, 'branch', branchId)) {
      throw new ForbiddenException('Branch access denied');
    }
  }

  private mapAttendance(row: Record<string, unknown>) {
    return {
      id: row.id,
      branchId: row.branch_id,
      subjectType: row.subject_type,
      subjectId: row.subject_id,
      eventType: row.event_type,
      occurredAt: new Date(row.occurred_at as Date).toISOString(),
      withinGeofence: row.within_geofence,
    };
  }

  private mapInvoice(row: Record<string, unknown>) {
    return {
      id: row.id,
      branchId: row.branch_id,
      studentId: row.student_id,
      invoiceNumber: row.invoice_number,
      description: row.description,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      status: row.status,
      issuedOn: String(row.issued_on).slice(0, 10),
      dueOn: row.due_on ? String(row.due_on).slice(0, 10) : null,
    };
  }
}
