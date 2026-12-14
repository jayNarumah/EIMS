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
  AssignFeePaymentGroupRequest,
  AllocateHostelBedRequest,
  BulkClassAttendanceRequest,
  CreateClinicVisitRequest,
  CreateFeeInvoiceRequest,
  CreateFeePaymentGroupRequest,
  CreateFeeStructureRequest,
  CreateGeofenceZoneRequest,
  CreateBankStatementRequest,
  CreateJournalEntryRequest,
  CreatePayrollRunRequest,
  MatchBankStatementLineRequest,
  CreateProcurementRequest,
  LoanLibraryItemRequest,
  RecordAttendanceEventRequest,
  RecordFieldVisitRequest,
  RecordFeePaymentRequest,
  RecordInventoryMovementRequest,
  SelfAttendanceRequest,
  AssignTransportStudentRequest,
  UpsertHostelRoomRequest,
  UpsertInstitutionPaymentMethodRequest,
  UpsertInventoryItemRequest,
  UpsertLibraryItemRequest,
  UpsertTransportRouteRequest,
  UpsertTransportVehicleRequest,
  UpsertWebsitePageRequest,
} from '@plentywise/contracts';
import { PolicyFeatureKeys } from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantBrandingService } from '../settings/tenant-branding.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import { payslipToPdf, type PayslipSnapshot } from './payslip-pdf';

@Injectable()
export class OperationsService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
    private readonly tenantBranding: TenantBrandingService,
  ) {}

  async recordAttendance(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: RecordAttendanceEventRequest,
    clientRecordId?: string | null,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.attendance');
    if (input.subjectType === 'staff') {
      throw new BadRequestException(
        'Staff must sign their own attendance via self check-in / check-out',
      );
    }
    this.assertBranch(
      grants,
      PermissionKeys.ATTENDANCE_STUDENTS_RECORD,
      input.branchId,
    );
    return this.insertAttendanceEvent(tenantId, actorId, input, clientRecordId);
  }

  async recordClassAttendance(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: BulkClassAttendanceRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.attendance');
    this.assertBranch(grants, PermissionKeys.ATTENDANCE_STUDENTS_RECORD, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const classes = await ds.query(
      `SELECT id, branch_id, name FROM academic_classes WHERE id = $1`,
      [input.classId],
    );
    if (!classes.length) {
      throw new NotFoundException('Class not found');
    }
    if (String(classes[0].branch_id) !== input.branchId) {
      throw new BadRequestException('Class does not belong to the selected branch');
    }
    const roster = await ds.query(
      `
      SELECT e.student_id
      FROM student_enrollments e
      WHERE e.class_id = $1 AND e.status = 'active'
      `,
      [input.classId],
    );
    const rosterIds = new Set(roster.map((row: { student_id: string }) => String(row.student_id)));
    if (!rosterIds.size) {
      throw new BadRequestException('Class has no active students');
    }
    const saved = [];
    for (const entry of input.entries) {
      if (!rosterIds.has(entry.studentId)) {
        throw new BadRequestException(`Student ${entry.studentId} is not on this class roster`);
      }
      const row = await this.insertAttendanceEvent(tenantId, actorId, {
        branchId: input.branchId,
        subjectType: 'student',
        subjectId: entry.studentId,
        eventType: entry.eventType,
        occurredAt: input.occurredAt,
      });
      saved.push(row);
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: 'attendance.class_bulk',
      resource: `class:${input.classId}`,
      payload: {
        classId: input.classId,
        branchId: input.branchId,
        count: saved.length,
      },
    });
    return {
      classId: input.classId,
      className: classes[0].name,
      count: saved.length,
      events: saved,
    };
  }

  /**
   * Staff self-sign: subject is always the authenticated actor; live coordinates required.
   */
  async recordSelfAttendance(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    eventType: 'check_in' | 'check_out',
    input: SelfAttendanceRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.attendance');
    const permission =
      eventType === 'check_in'
        ? PermissionKeys.ATTENDANCE_SELF_CHECKIN
        : PermissionKeys.ATTENDANCE_SELF_CHECKOUT;
    this.assertBranch(grants, permission, input.branchId);
    if (!Number.isFinite(input.latitude) || !Number.isFinite(input.longitude)) {
      throw new BadRequestException('Live latitude and longitude are required for staff self-sign');
    }
    return this.insertAttendanceEvent(tenantId, actorId, {
      branchId: input.branchId,
      subjectType: 'staff',
      subjectId: actorId,
      eventType,
      latitude: input.latitude,
      longitude: input.longitude,
    });
  }

  private async insertAttendanceEvent(
    tenantId: string,
    actorId: string,
    input: RecordAttendanceEventRequest,
    clientRecordId?: string | null,
  ) {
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
        latitude, longitude, within_geofence, recorded_by, client_record_id
      )
      VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()), $6, $7, $8, $9, $10)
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
        clientRecordId?.trim() || null,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action:
        input.subjectType === 'staff' && input.subjectId === actorId
          ? `attendance.self.${input.eventType === 'check_out' ? 'checkout' : 'checkin'}`
          : 'attendance.record',
      resource: `attendance:${rows[0].id}`,
      payload: {
        eventType: input.eventType,
        branchId: input.branchId,
        withinGeofence,
        subjectType: input.subjectType,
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
        const selfScope = this.listScope(grants, PermissionKeys.ATTENDANCE_SELF_CHECKIN, branchId);
        if (selfScope !== 'all' && selfScope.length === 0) {
          const outScope = this.listScope(grants, PermissionKeys.ATTENDANCE_SELF_CHECKOUT, branchId);
          if (outScope !== 'all' && outScope.length === 0) {
            throw new ForbiddenException('Branch access denied');
          }
          return this.queryGeofenceZones(tenantId, outScope);
        }
        return this.queryGeofenceZones(tenantId, selfScope);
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
      SELECT i.id, i.branch_id, i.student_id, i.invoice_number, i.description, i.amount_minor, i.currency,
             i.status, i.issued_on::text, i.due_on::text, i.group_id, i.assignment_id,
             COALESCE(i.allow_partial, TRUE) AS allow_partial,
             COALESCE(i.min_payment_minor, 0) AS min_payment_minor,
             COALESCE((
               SELECT SUM(p.amount_minor) FROM fee_payments p WHERE p.invoice_id = i.id
             ), 0)::text AS paid_minor
      FROM fee_invoices i
      ${scope === 'all' ? '' : 'WHERE i.branch_id = ANY($1::uuid[])'}
      ORDER BY i.issued_on DESC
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
    actorId?: string,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.attendance');
    let scope = this.listScope(grants, PermissionKeys.ATTENDANCE_RECORDS_VIEW, branchId);
    let selfOnly = false;
    if (scope !== 'all' && scope.length === 0) {
      const selfIn = this.listScope(grants, PermissionKeys.ATTENDANCE_SELF_CHECKIN, branchId);
      const selfOut = this.listScope(grants, PermissionKeys.ATTENDANCE_SELF_CHECKOUT, branchId);
      const canSelf =
        (selfIn === 'all' || selfIn.length > 0 || selfOut === 'all' || selfOut.length > 0) && !!actorId;
      if (!canSelf) {
        throw new ForbiddenException('Branch access denied');
      }
      selfOnly = true;
      if (selfIn === 'all' || selfOut === 'all') {
        scope = 'all';
      } else {
        scope = Array.from(new Set([...selfIn, ...selfOut]));
      }
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    if (selfOnly) {
      params.push(actorId);
      where.push(`subject_type = 'staff'`);
      where.push(`subject_id = $${params.length}`);
    } else {
      if (filters?.subjectId) {
        params.push(filters.subjectId);
        where.push(`subject_id = $${params.length}`);
      }
      if (filters?.subjectType) {
        params.push(filters.subjectType);
        where.push(`subject_type = $${params.length}`);
      }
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
    let description = input.description;
    let amountMinor = input.amountMinor;
    let currency = input.currency;
    if (input.structureId) {
      const structures = await ds.query(
        `SELECT id, branch_id, name, amount_minor, currency FROM fee_structures WHERE id = $1`,
        [input.structureId],
      );
      if (!structures.length) {
        throw new NotFoundException('Fee structure not found');
      }
      if (String(structures[0].branch_id) !== input.branchId) {
        throw new ForbiddenException('Fee structure does not belong to invoice branch');
      }
      description = description || String(structures[0].name);
      amountMinor = Number(structures[0].amount_minor);
      currency = String(structures[0].currency || currency);
    }
    const invoiceNumber =
      input.invoiceNumber?.trim() ||
      (await this.nextInvoiceNumber(ds, input.branchId));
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
        invoiceNumber,
        description,
        amountMinor,
        currency,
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
      `
      SELECT id, branch_id, amount_minor, status,
             COALESCE(allow_partial, TRUE) AS allow_partial,
             COALESCE(min_payment_minor, 0) AS min_payment_minor
      FROM fee_invoices WHERE id = $1
      `,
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
    const paidSoFarRows = await ds.query(
      `SELECT COALESCE(SUM(amount_minor),0)::text AS paid FROM fee_payments WHERE invoice_id = $1`,
      [input.invoiceId],
    );
    const paidSoFar = Number(paidSoFarRows[0]?.paid ?? 0);
    const outstanding = Number(invoices[0].amount_minor) - paidSoFar;
    if (outstanding <= 0) {
      throw new BadRequestException('Invoice is already fully paid');
    }
    if (input.amountMinor > outstanding) {
      throw new BadRequestException('Payment exceeds outstanding balance');
    }
    const allowPartial = Boolean(invoices[0].allow_partial);
    const minPayment = Number(invoices[0].min_payment_minor ?? 0);
    if (!allowPartial && input.amountMinor < outstanding) {
      throw new BadRequestException('Partial payments are not allowed on this invoice');
    }
    if (allowPartial && input.amountMinor < outstanding && minPayment > 0 && input.amountMinor < minPayment) {
      throw new BadRequestException(`Minimum payment accepted is ${minPayment} minor units`);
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
    const journalEntryId = await this.postFeeReceiptJournal(ds, {
      branchId: input.branchId,
      amountMinor: input.amountMinor,
      method: input.method,
      actorId,
      memo: `Fee payment ${rows[0].id}`,
    });
    if (journalEntryId) {
      await ds.query(`UPDATE fee_payments SET journal_entry_id = $2 WHERE id = $1`, [
        rows[0].id,
        journalEntryId,
      ]);
    }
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
      payload: { amountMinor: input.amountMinor, invoiceId: input.invoiceId, journalEntryId },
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
      journalEntryId,
    };
  }

  /**
   * INV-11: post a simple cash/bank receipt journal (Dr Cash, Cr Fee Income).
   * Returns null when chart accounts are missing rather than inventing balances.
   */
  async postFeeReceiptJournal(
    ds: {
      query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
    },
    input: {
      branchId: string;
      amountMinor: number;
      method: string;
      actorId: string | null;
      memo: string;
    },
  ): Promise<string | null> {
    if (input.amountMinor <= 0) {
      return null;
    }
    const accounts = await ds.query(
      `
      SELECT id, code FROM gl_accounts
      WHERE code IN ('1000', '4000')
      `,
    );
    const cash = accounts.find((row) => String(row.code) === '1000');
    const income = accounts.find((row) => String(row.code) === '4000');
    if (!cash || !income) {
      return null;
    }
    const entryNumber = `FEE-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)
      .toString(36)
      .toUpperCase()}`;
    const entries = await ds.query(
      `
      INSERT INTO gl_journal_entries (branch_id, entry_number, memo, posted_on, created_by)
      VALUES ($1, $2, $3, CURRENT_DATE, $4)
      RETURNING id
      `,
      [input.branchId, entryNumber, input.memo.slice(0, 500), input.actorId],
    );
    const entryId = String(entries[0].id);
    await ds.query(
      `
      INSERT INTO gl_journal_lines (entry_id, account_id, debit_minor, credit_minor)
      VALUES
        ($1, $2, $4, 0),
        ($1, $3, 0, $4)
      `,
      [entryId, cash.id, income.id, input.amountMinor],
    );
    return entryId;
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

  async listBankStatements(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.accounting');
    const scope = this.listScope(grants, PermissionKeys.ACCOUNTING_BANK_RECON_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`s.branch_id = ANY($${params.length}::uuid[])`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`s.branch_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT s.id, s.branch_id, s.account_code, s.statement_date::text, s.reference,
             s.opening_balance_minor, s.closing_balance_minor, s.currency, s.status,
             s.reconciled_at, s.created_at,
             COALESCE((SELECT COUNT(*) FROM gl_bank_statement_lines l WHERE l.statement_id = s.id), 0)::int AS line_count,
             COALESCE((SELECT COUNT(*) FROM gl_bank_statement_lines l WHERE l.statement_id = s.id AND l.matched_journal_entry_id IS NOT NULL), 0)::int AS matched_count
      FROM gl_bank_statements s
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY s.statement_date DESC, s.created_at DESC
      LIMIT 100
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      accountCode: row.account_code,
      statementDate: String(row.statement_date).slice(0, 10),
      reference: row.reference,
      openingBalanceMinor: Number(row.opening_balance_minor),
      closingBalanceMinor: Number(row.closing_balance_minor),
      currency: row.currency,
      status: row.status,
      lineCount: Number(row.line_count),
      matchedCount: Number(row.matched_count),
      reconciledAt: row.reconciled_at ? new Date(row.reconciled_at as Date).toISOString() : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async getBankStatement(tenantId: string, grants: GrantTuple[], statementId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.accounting');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const statements = await ds.query(
      `
      SELECT id, branch_id, account_code, statement_date::text, reference,
             opening_balance_minor, closing_balance_minor, currency, status, reconciled_at, created_at
      FROM gl_bank_statements WHERE id = $1
      `,
      [statementId],
    );
    if (!statements.length) {
      throw new NotFoundException('Bank statement not found');
    }
    this.assertBranch(
      grants,
      PermissionKeys.ACCOUNTING_BANK_RECON_VIEW,
      String(statements[0].branch_id),
    );
    const lines = await ds.query(
      `
      SELECT id, line_date::text, description, amount_minor, external_ref,
             matched_journal_entry_id, matched_at
      FROM gl_bank_statement_lines
      WHERE statement_id = $1
      ORDER BY line_date ASC, created_at ASC
      `,
      [statementId],
    );
    const s = statements[0];
    return {
      id: s.id,
      branchId: s.branch_id,
      accountCode: s.account_code,
      statementDate: String(s.statement_date).slice(0, 10),
      reference: s.reference,
      openingBalanceMinor: Number(s.opening_balance_minor),
      closingBalanceMinor: Number(s.closing_balance_minor),
      currency: s.currency,
      status: s.status,
      reconciledAt: s.reconciled_at ? new Date(s.reconciled_at as Date).toISOString() : null,
      createdAt: new Date(s.created_at as Date).toISOString(),
      lines: lines.map((row: Record<string, unknown>) => ({
        id: row.id,
        lineDate: String(row.line_date).slice(0, 10),
        description: row.description,
        amountMinor: Number(row.amount_minor),
        externalRef: row.external_ref,
        matchedJournalEntryId: row.matched_journal_entry_id,
        matchedAt: row.matched_at ? new Date(row.matched_at as Date).toISOString() : null,
      })),
    };
  }

  async createBankStatement(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateBankStatementRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.accounting');
    this.assertBranch(grants, PermissionKeys.ACCOUNTING_BANK_RECON_MANAGE, input.branchId);
    const lineSum = input.lines.reduce((sum, line) => sum + line.amountMinor, 0);
    const expected = input.closingBalanceMinor - input.openingBalanceMinor;
    if (lineSum !== expected) {
      throw new BadRequestException(
        `Statement lines must sum to closing − opening (${expected} minor units)`,
      );
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const statements = await ds.query(
      `
      INSERT INTO gl_bank_statements (
        branch_id, account_code, statement_date, reference,
        opening_balance_minor, closing_balance_minor, currency, created_by
      )
      VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8)
      RETURNING id
      `,
      [
        input.branchId,
        input.accountCode,
        input.statementDate,
        input.reference,
        input.openingBalanceMinor,
        input.closingBalanceMinor,
        input.currency,
        actorId,
      ],
    );
    const statementId = String(statements[0].id);
    for (const line of input.lines) {
      await ds.query(
        `
        INSERT INTO gl_bank_statement_lines (
          statement_id, line_date, description, amount_minor, external_ref
        )
        VALUES ($1, $2::date, $3, $4, $5)
        `,
        [statementId, line.lineDate, line.description, line.amountMinor, line.externalRef ?? null],
      );
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: 'accounting.bank_recon.create',
      resource: `bank_statement:${statementId}`,
      payload: { branchId: input.branchId, reference: input.reference, lines: input.lines.length },
    });
    return this.getBankStatement(tenantId, grants, statementId);
  }

  async matchBankStatementLine(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    lineId: string,
    input: MatchBankStatementLineRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.accounting');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const lines = await ds.query(
      `
      SELECT l.id, l.statement_id, l.amount_minor, l.matched_journal_entry_id, s.branch_id, s.status
      FROM gl_bank_statement_lines l
      INNER JOIN gl_bank_statements s ON s.id = l.statement_id
      WHERE l.id = $1
      `,
      [lineId],
    );
    if (!lines.length) {
      throw new NotFoundException('Statement line not found');
    }
    const line = lines[0];
    this.assertBranch(
      grants,
      PermissionKeys.ACCOUNTING_BANK_RECON_MANAGE,
      String(line.branch_id),
    );
    if (line.status !== 'open') {
      throw new BadRequestException('Only open statements can be matched');
    }
    if (line.matched_journal_entry_id) {
      throw new BadRequestException('Line is already matched');
    }
    const journals = await ds.query(
      `
      SELECT e.id, e.branch_id,
             COALESCE(SUM(l.debit_minor), 0) - COALESCE(SUM(l.credit_minor), 0) AS net_minor
      FROM gl_journal_entries e
      LEFT JOIN gl_journal_lines l ON l.entry_id = e.id
      WHERE e.id = $1
      GROUP BY e.id
      `,
      [input.journalEntryId],
    );
    if (!journals.length) {
      throw new NotFoundException('Journal entry not found');
    }
    if (String(journals[0].branch_id) !== String(line.branch_id)) {
      throw new ForbiddenException('Journal entry must belong to the same branch');
    }
    const amount = Number(line.amount_minor);
    const net = Number(journals[0].net_minor);
    if (Math.abs(net) !== Math.abs(amount)) {
      throw new BadRequestException('Journal net amount must equal statement line amount');
    }
    await ds.query(
      `
      UPDATE gl_bank_statement_lines
      SET matched_journal_entry_id = $2, matched_at = NOW(), matched_by = $3
      WHERE id = $1
      `,
      [lineId, input.journalEntryId, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'accounting.bank_recon.match',
      resource: `bank_statement_line:${lineId}`,
      payload: { journalEntryId: input.journalEntryId },
    });
    return this.getBankStatement(tenantId, grants, String(line.statement_id));
  }

  async completeBankStatement(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    statementId: string,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.accounting');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const statements = await ds.query(
      `SELECT id, branch_id, status FROM gl_bank_statements WHERE id = $1`,
      [statementId],
    );
    if (!statements.length) {
      throw new NotFoundException('Bank statement not found');
    }
    this.assertBranch(
      grants,
      PermissionKeys.ACCOUNTING_BANK_RECON_MANAGE,
      String(statements[0].branch_id),
    );
    if (statements[0].status !== 'open') {
      throw new BadRequestException('Only open statements can be reconciled');
    }
    const unmatched = await ds.query(
      `
      SELECT COUNT(*)::int AS c
      FROM gl_bank_statement_lines
      WHERE statement_id = $1 AND matched_journal_entry_id IS NULL
      `,
      [statementId],
    );
    if (Number(unmatched[0].c) > 0) {
      throw new BadRequestException('All statement lines must be matched before reconcile');
    }
    await ds.query(
      `
      UPDATE gl_bank_statements
      SET status = 'reconciled', reconciled_at = NOW()
      WHERE id = $1
      `,
      [statementId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'accounting.bank_recon.complete',
      resource: `bank_statement:${statementId}`,
      payload: {},
    });
    return this.getBankStatement(tenantId, grants, statementId);
  }

  private async resolvePayrollTax(tenantId: string): Promise<{ enabled: boolean; rateBps: number; footer: string }> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT key, value_json
      FROM settings
      WHERE scope_type = 'tenant' AND is_active
        AND key IN ('payroll.tax.enabled', 'payroll.tax.rate_bps', 'payroll.payslip.footer')
      `,
    );
    const map = new Map<string, unknown>(
      rows.map((row: { key: string; value_json: unknown }) => [row.key, row.value_json]),
    );
    const enabledRaw = map.get('payroll.tax.enabled');
    const enabled = enabledRaw === true || enabledRaw === 'true';
    const rateRaw = map.get('payroll.tax.rate_bps');
    const rateBps = Number(rateRaw ?? 750);
    const footerRaw = map.get('payroll.payslip.footer');
    const footer =
      typeof footerRaw === 'string'
        ? footerRaw.replace(/^"|"$/g, '')
        : 'This payslip is generated by the school payroll module.';
    return { enabled, rateBps: Number.isFinite(rateBps) ? rateBps : 750, footer };
  }

  async createPayrollRun(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreatePayrollRunRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.payroll');
    this.assertBranch(grants, PermissionKeys.PAYROLL_RUNS_MANAGE, input.branchId);
    const taxPolicy = await this.resolvePayrollTax(tenantId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const computed: Array<{
      staffUserId: string;
      staffName: string;
      grossMinor: number;
      taxMinor: number;
      netMinor: number;
    }> = [];
    for (const item of input.items) {
      const staff = await ds.query(
        `SELECT id, home_branch_id, display_name FROM staff_users WHERE id = $1`,
        [item.staffUserId],
      );
      if (!staff.length) {
        throw new NotFoundException(`Staff not found: ${item.staffUserId}`);
      }
      if (staff[0].home_branch_id && String(staff[0].home_branch_id) !== input.branchId) {
        throw new ForbiddenException('Payroll item staff must belong to run branch');
      }
      const grossMinor = item.grossMinor;
      const taxMinor =
        item.taxMinor != null
          ? item.taxMinor
          : taxPolicy.enabled
            ? Math.floor((grossMinor * taxPolicy.rateBps) / 10_000)
            : 0;
      const netMinor = item.netMinor != null ? item.netMinor : Math.max(grossMinor - taxMinor, 0);
      if (netMinor > grossMinor) {
        throw new BadRequestException('Net pay cannot exceed gross');
      }
      computed.push({
        staffUserId: item.staffUserId,
        staffName: String(staff[0].display_name ?? 'Staff'),
        grossMinor,
        taxMinor,
        netMinor,
      });
    }
    const gross = computed.reduce((sum, item) => sum + item.grossMinor, 0);
    const net = computed.reduce((sum, item) => sum + item.netMinor, 0);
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
    for (const item of computed) {
      const payslip = {
        staffName: item.staffName,
        periodLabel: input.periodLabel,
        grossMinor: item.grossMinor,
        taxMinor: item.taxMinor,
        netMinor: item.netMinor,
        currency: input.currency,
        footer: taxPolicy.footer,
      };
      await ds.query(
        `
        INSERT INTO payroll_items (run_id, staff_user_id, gross_minor, net_minor, tax_minor, payslip_json)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb)
        `,
        [
          runs[0].id,
          item.staffUserId,
          item.grossMinor,
          item.netMinor,
          item.taxMinor,
          JSON.stringify(payslip),
        ],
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
      itemCount: computed.length,
    };
  }

  async listPayslips(tenantId: string, grants: GrantTuple[], runId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.payroll');
    if (!hasPermissionGrant(grants, PermissionKeys.PAYROLL_PAYSLIPS_VIEW)) {
      throw new ForbiddenException('Payslip view permission required');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const runs = await ds.query(`SELECT id, branch_id, period_label, currency FROM payroll_runs WHERE id = $1`, [
      runId,
    ]);
    if (!runs.length) {
      throw new NotFoundException('Payroll run not found');
    }
    this.assertBranch(grants, PermissionKeys.PAYROLL_PAYSLIPS_VIEW, String(runs[0].branch_id));
    const rows = await ds.query(
      `
      SELECT i.id, i.staff_user_id, i.gross_minor, i.net_minor, i.tax_minor, i.payslip_json,
             s.display_name
      FROM payroll_items i
      INNER JOIN staff_users s ON s.id = i.staff_user_id
      WHERE i.run_id = $1
      ORDER BY s.display_name ASC
      `,
      [runId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      runId,
      staffUserId: row.staff_user_id,
      staffName: row.display_name,
      periodLabel: runs[0].period_label,
      currency: runs[0].currency,
      grossMinor: Number(row.gross_minor),
      taxMinor: Number(row.tax_minor ?? 0),
      netMinor: Number(row.net_minor),
      payslip: row.payslip_json,
    }));
  }

  async getPayslipPdf(
    tenantId: string,
    grants: GrantTuple[],
    runId: string,
    itemId: string,
    host: string,
    slug: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.payroll');
    if (!hasPermissionGrant(grants, PermissionKeys.PAYROLL_PAYSLIPS_VIEW)) {
      throw new ForbiddenException('Payslip view permission required');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const runs = await ds.query(
      `SELECT id, branch_id, period_label, currency FROM payroll_runs WHERE id = $1`,
      [runId],
    );
    if (!runs.length) {
      throw new NotFoundException('Payroll run not found');
    }
    this.assertBranch(grants, PermissionKeys.PAYROLL_PAYSLIPS_VIEW, String(runs[0].branch_id));
    const items = await ds.query(
      `
      SELECT i.id, i.gross_minor, i.net_minor, i.tax_minor, i.payslip_json, s.display_name
      FROM payroll_items i
      INNER JOIN staff_users s ON s.id = i.staff_user_id
      WHERE i.run_id = $1 AND i.id = $2
      `,
      [runId, itemId],
    );
    if (!items.length) {
      throw new NotFoundException('Payslip not found');
    }
    const row = items[0] as Record<string, unknown>;
    const stored = row.payslip_json as Partial<PayslipSnapshot> | null;
    const snapshot: PayslipSnapshot = {
      staffName: String(stored?.staffName ?? row.display_name ?? 'Staff'),
      periodLabel: String(stored?.periodLabel ?? runs[0].period_label),
      grossMinor: Number(stored?.grossMinor ?? row.gross_minor),
      taxMinor: Number(stored?.taxMinor ?? row.tax_minor ?? 0),
      netMinor: Number(stored?.netMinor ?? row.net_minor),
      currency: String(stored?.currency ?? runs[0].currency ?? 'NGN'),
      footer: typeof stored?.footer === 'string' ? stored.footer : undefined,
    };
    let branding = null;
    try {
      branding = await this.tenantBranding.getPublicBranding(tenantId, host, slug);
    } catch {
      branding = null;
    }
    const buffer = await payslipToPdf(snapshot, branding);
    const safeStaff = snapshot.staffName.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '');
    const filename = `payslip-${snapshot.periodLabel}-${safeStaff || 'staff'}.pdf`;
    return { buffer, filename };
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

  async listPaymentMethods(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    if (
      !hasPermissionGrant(grants, PermissionKeys.FEES_METHODS_VIEW) &&
      !hasPermissionGrant(grants, PermissionKeys.FEES_STRUCTURES_VIEW) &&
      !hasPermissionGrant(grants, PermissionKeys.FEES_INVOICES_VIEW)
    ) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, method_type, label, enabled, details_json, sort_order, created_at, updated_at
      FROM institution_payment_methods
      WHERE branch_id IS NULL
         OR ($1::uuid IS NOT NULL AND branch_id = $1::uuid)
      ORDER BY sort_order ASC, label ASC
      `,
      [branchId ?? null],
    );
    return rows.map((row: Record<string, unknown>) => this.mapPaymentMethod(row));
  }

  async upsertPaymentMethod(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: UpsertInstitutionPaymentMethodRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    if (!hasPermissionGrant(grants, PermissionKeys.FEES_METHODS_MANAGE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (input.branchId) {
      this.assertBranch(grants, PermissionKeys.FEES_METHODS_MANAGE, input.branchId);
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const details = input.details ?? {};
    let rows: Record<string, unknown>[];
    if (input.id) {
      rows = await ds.query(
        `
        UPDATE institution_payment_methods
        SET method_type = $2,
            label = $3,
            enabled = $4,
            details_json = $5::jsonb,
            sort_order = $6,
            branch_id = $7,
            updated_at = NOW()
        WHERE id = $1
        RETURNING id, branch_id, method_type, label, enabled, details_json, sort_order, created_at, updated_at
        `,
        [
          input.id,
          input.methodType,
          input.label,
          input.enabled,
          JSON.stringify(details),
          input.sortOrder ?? 0,
          input.branchId ?? null,
        ],
      );
      if (!rows.length) {
        throw new NotFoundException('Payment method not found');
      }
    } else {
      rows = await ds.query(
        `
        INSERT INTO institution_payment_methods (
          branch_id, method_type, label, enabled, details_json, sort_order
        )
        VALUES ($1, $2, $3, $4, $5::jsonb, $6)
        RETURNING id, branch_id, method_type, label, enabled, details_json, sort_order, created_at, updated_at
        `,
        [
          input.branchId ?? null,
          input.methodType,
          input.label,
          input.enabled,
          JSON.stringify(details),
          input.sortOrder ?? 0,
        ],
      );
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: input.id ? 'fees.method.update' : 'fees.method.create',
      resource: `payment_method:${rows[0].id}`,
      payload: { methodType: input.methodType, enabled: input.enabled },
    });
    return this.mapPaymentMethod(rows[0]);
  }

  private async nextInvoiceNumber(
    ds: { query: (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]> },
    branchId: string,
  ) {
    const prefixRows = await ds.query(
      `
      SELECT value_json
      FROM settings
      WHERE key = 'fees.receipt_prefix' AND scope_type = 'tenant' AND is_active
      ORDER BY updated_at DESC NULLS LAST
      LIMIT 1
      `,
    );
    const prefixRaw = prefixRows[0]?.value_json;
    const prefix =
      (typeof prefixRaw === 'string' ? prefixRaw.trim() : 'INV') || 'INV';
    const year = new Date().getFullYear();
    const countRows = await ds.query(
      `
      SELECT COUNT(*)::int AS count
      FROM fee_invoices
      WHERE branch_id = $1 AND EXTRACT(YEAR FROM issued_on) = $2
      `,
      [branchId, year],
    );
    const seq = Number(countRows[0]?.count ?? 0) + 1;
    return `${prefix}/${year}/${String(seq).padStart(4, '0')}`;
  }

  private mapPaymentMethod(row: Record<string, unknown>) {
    const details =
      typeof row.details_json === 'string'
        ? JSON.parse(row.details_json)
        : (row.details_json as Record<string, unknown>) ?? {};
    return {
      id: row.id,
      branchId: row.branch_id,
      methodType: row.method_type,
      label: row.label,
      enabled: Boolean(row.enabled),
      details,
      sortOrder: Number(row.sort_order ?? 0),
      createdAt: new Date(row.created_at as Date).toISOString(),
      updatedAt: new Date(row.updated_at as Date).toISOString(),
    };
  }

  async listTransportVehicles(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    const scope = this.listScope(grants, PermissionKeys.OPS_TRANSPORT_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`branch_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT id, branch_id, plate_number, label, capacity, active, created_at
      FROM ops_transport_vehicles
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY label ASC
      LIMIT 200
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      plateNumber: row.plate_number,
      label: row.label,
      capacity: Number(row.capacity),
      active: Boolean(row.active),
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async upsertTransportVehicle(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: UpsertTransportVehicleRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    this.assertBranch(grants, PermissionKeys.OPS_TRANSPORT_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO ops_transport_vehicles (id, branch_id, plate_number, label, capacity, active)
      VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6)
      ON CONFLICT (branch_id, plate_number) DO UPDATE
        SET label = EXCLUDED.label,
            capacity = EXCLUDED.capacity,
            active = EXCLUDED.active
      RETURNING id, branch_id, plate_number, label, capacity, active, created_at
      `,
      [
        input.id ?? null,
        input.branchId,
        input.plateNumber.trim().toUpperCase(),
        input.label.trim(),
        input.capacity,
        input.active ?? true,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.transport.vehicle.upsert',
      resource: `transport_vehicle:${rows[0].id}`,
      payload: { plateNumber: input.plateNumber },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      plateNumber: rows[0].plate_number,
      label: rows[0].label,
      capacity: Number(rows[0].capacity),
      active: Boolean(rows[0].active),
    };
  }

  async listTransportRoutes(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    const scope = this.listScope(grants, PermissionKeys.OPS_TRANSPORT_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`r.branch_id = ANY($${params.length}::uuid[])`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`r.branch_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT r.id, r.branch_id, r.vehicle_id, r.code, r.name, r.departure_time, r.active, r.created_at,
             v.label AS vehicle_label, v.plate_number,
             COALESCE((SELECT COUNT(*) FROM ops_transport_assignments a WHERE a.route_id = r.id AND a.active), 0)::int AS assigned_count
      FROM ops_transport_routes r
      LEFT JOIN ops_transport_vehicles v ON v.id = r.vehicle_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY r.name ASC
      LIMIT 200
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      vehicleId: row.vehicle_id,
      vehicleLabel: row.vehicle_label,
      plateNumber: row.plate_number,
      code: row.code,
      name: row.name,
      departureTime: row.departure_time,
      active: Boolean(row.active),
      assignedCount: Number(row.assigned_count),
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async upsertTransportRoute(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: UpsertTransportRouteRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    this.assertBranch(grants, PermissionKeys.OPS_TRANSPORT_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO ops_transport_routes (id, branch_id, vehicle_id, code, name, departure_time, active)
      VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7)
      ON CONFLICT (branch_id, code) DO UPDATE
        SET vehicle_id = EXCLUDED.vehicle_id,
            name = EXCLUDED.name,
            departure_time = EXCLUDED.departure_time,
            active = EXCLUDED.active
      RETURNING id, branch_id, vehicle_id, code, name, departure_time, active, created_at
      `,
      [
        input.id ?? null,
        input.branchId,
        input.vehicleId ?? null,
        input.code.trim().toLowerCase(),
        input.name.trim(),
        input.departureTime ?? null,
        input.active ?? true,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.transport.route.upsert',
      resource: `transport_route:${rows[0].id}`,
      payload: { code: input.code },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      vehicleId: rows[0].vehicle_id,
      code: rows[0].code,
      name: rows[0].name,
      departureTime: rows[0].departure_time,
      active: Boolean(rows[0].active),
    };
  }

  async assignTransportStudent(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: AssignTransportStudentRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const routes = await ds.query(`SELECT id, branch_id FROM ops_transport_routes WHERE id = $1`, [
      input.routeId,
    ]);
    if (!routes.length) {
      throw new NotFoundException('Transport route not found');
    }
    this.assertBranch(grants, PermissionKeys.OPS_TRANSPORT_MANAGE, String(routes[0].branch_id));
    const rows = await ds.query(
      `
      INSERT INTO ops_transport_assignments (route_id, student_id, pickup_point, active)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (route_id, student_id) DO UPDATE
        SET pickup_point = EXCLUDED.pickup_point,
            active = EXCLUDED.active
      RETURNING id, route_id, student_id, pickup_point, active, created_at
      `,
      [input.routeId, input.studentId, input.pickupPoint ?? null, input.active ?? true],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.transport.assign',
      resource: `transport_assignment:${rows[0].id}`,
      payload: { routeId: input.routeId, studentId: input.studentId },
    });
    return {
      id: rows[0].id,
      routeId: rows[0].route_id,
      studentId: rows[0].student_id,
      pickupPoint: rows[0].pickup_point,
      active: Boolean(rows[0].active),
    };
  }

  async listTransportAssignments(
    tenantId: string,
    grants: GrantTuple[],
    branchId?: string,
    routeId?: string,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    const scope = this.listScope(grants, PermissionKeys.OPS_TRANSPORT_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = ['a.active = TRUE'];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`r.branch_id = ANY($${params.length}::uuid[])`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`r.branch_id = $${params.length}`);
    }
    if (routeId) {
      params.push(routeId);
      where.push(`a.route_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT a.id, a.route_id, a.student_id, a.pickup_point, a.active, a.created_at,
             r.code AS route_code, r.name AS route_name, r.departure_time,
             s.admission_number, s.first_name, s.last_name,
             v.label AS vehicle_label, v.plate_number AS vehicle_plate
      FROM ops_transport_assignments a
      INNER JOIN ops_transport_routes r ON r.id = a.route_id
      INNER JOIN students s ON s.id = a.student_id
      LEFT JOIN ops_transport_vehicles v ON v.id = r.vehicle_id
      WHERE ${where.join(' AND ')}
      ORDER BY r.name ASC, s.last_name ASC, s.first_name ASC
      LIMIT 500
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      routeId: row.route_id,
      routeCode: row.route_code,
      routeName: row.route_name,
      departureTime: row.departure_time,
      studentId: row.student_id,
      studentName: `${row.first_name} ${row.last_name}`.trim(),
      admissionNumber: row.admission_number,
      pickupPoint: row.pickup_point,
      vehicleLabel: row.vehicle_label,
      vehiclePlate: row.vehicle_plate,
      active: Boolean(row.active),
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async listHostelRooms(tenantId: string, grants: GrantTuple[], branchId?: string) {
    return this.listNamedOps(
      tenantId,
      grants,
      PermissionKeys.OPS_HOSTEL_VIEW,
      branchId,
      `
      SELECT r.id, r.branch_id, r.code, r.name, r.capacity, r.active, r.created_at,
             COALESCE((SELECT COUNT(*) FROM ops_hostel_allocations a WHERE a.room_id = r.id AND a.active), 0)::int AS occupied
      FROM ops_hostel_rooms r
      `,
      'r',
      (row) => ({
        id: row.id,
        branchId: row.branch_id,
        code: row.code,
        name: row.name,
        capacity: Number(row.capacity),
        occupied: Number(row.occupied),
        active: Boolean(row.active),
      }),
      PolicyFeatureKeys.hostel,
    );
  }

  async upsertHostelRoom(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: UpsertHostelRoomRequest,
  ) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.hostel);
    this.assertBranch(grants, PermissionKeys.OPS_HOSTEL_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO ops_hostel_rooms (branch_id, code, name, capacity, active)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (branch_id, code) DO UPDATE
        SET name = EXCLUDED.name, capacity = EXCLUDED.capacity, active = EXCLUDED.active
      RETURNING id, branch_id, code, name, capacity, active
      `,
      [input.branchId, input.code.trim().toLowerCase(), input.name.trim(), input.capacity, input.active ?? true],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.hostel.room.upsert',
      resource: `hostel_room:${rows[0].id}`,
      payload: { code: input.code },
    });
    return rows[0];
  }

  async allocateHostel(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: AllocateHostelBedRequest,
  ) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.hostel);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rooms = await ds.query(`SELECT id, branch_id, capacity FROM ops_hostel_rooms WHERE id = $1`, [
      input.roomId,
    ]);
    if (!rooms.length) {
      throw new NotFoundException('Hostel room not found');
    }
    this.assertBranch(grants, PermissionKeys.OPS_HOSTEL_MANAGE, String(rooms[0].branch_id));
    const occupied = await ds.query(
      `SELECT COUNT(*)::int AS count FROM ops_hostel_allocations WHERE room_id = $1 AND active`,
      [input.roomId],
    );
    if (input.active !== false && Number(occupied[0]?.count ?? 0) >= Number(rooms[0].capacity)) {
      throw new BadRequestException('Hostel room is at capacity');
    }
    const rows = await ds.query(
      `
      INSERT INTO ops_hostel_allocations (room_id, student_id, active)
      VALUES ($1, $2, $3)
      ON CONFLICT (room_id, student_id) DO UPDATE SET active = EXCLUDED.active
      RETURNING id, room_id, student_id, active
      `,
      [input.roomId, input.studentId, input.active ?? true],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.hostel.allocate',
      resource: `hostel_alloc:${rows[0].id}`,
      payload: { studentId: input.studentId },
    });
    return rows[0];
  }

  async listClinicVisits(tenantId: string, grants: GrantTuple[], branchId?: string) {
    return this.listNamedOps(
      tenantId,
      grants,
      PermissionKeys.OPS_CLINIC_VIEW,
      branchId,
      `
      SELECT v.id, v.branch_id, v.student_id, v.complaint, v.notes, v.visited_at,
             s.first_name, s.last_name
      FROM ops_clinic_visits v
      INNER JOIN students s ON s.id = v.student_id
      `,
      'v',
      (row) => ({
        id: row.id,
        branchId: row.branch_id,
        studentId: row.student_id,
        studentName: `${row.first_name} ${row.last_name}`,
        complaint: row.complaint,
        notes: row.notes,
        visitedAt: new Date(row.visited_at as Date).toISOString(),
      }),
      PolicyFeatureKeys.clinic,
    );
  }

  async createClinicVisit(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateClinicVisitRequest,
  ) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.clinic);
    this.assertBranch(grants, PermissionKeys.OPS_CLINIC_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO ops_clinic_visits (branch_id, student_id, complaint, notes, recorded_by)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, branch_id, student_id, complaint, notes, visited_at
      `,
      [input.branchId, input.studentId, input.complaint.trim(), input.notes ?? null, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.clinic.visit',
      resource: `clinic:${rows[0].id}`,
      payload: { studentId: input.studentId },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      studentId: rows[0].student_id,
      complaint: rows[0].complaint,
      notes: rows[0].notes,
      visitedAt: new Date(rows[0].visited_at as Date).toISOString(),
    };
  }

  async listLibraryItems(tenantId: string, grants: GrantTuple[], branchId?: string) {
    return this.listNamedOps(
      tenantId,
      grants,
      PermissionKeys.OPS_LIBRARY_VIEW,
      branchId,
      `
      SELECT i.id, i.branch_id, i.barcode, i.title, i.copies, i.created_at,
             COALESCE((SELECT COUNT(*) FROM ops_library_loans l WHERE l.item_id = i.id AND l.returned_at IS NULL), 0)::int AS on_loan
      FROM ops_library_items i
      `,
      'i',
      (row) => ({
        id: row.id,
        branchId: row.branch_id,
        barcode: row.barcode,
        title: row.title,
        copies: Number(row.copies),
        onLoan: Number(row.on_loan),
      }),
      PolicyFeatureKeys.library,
    );
  }

  async upsertLibraryItem(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: UpsertLibraryItemRequest,
  ) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.library);
    this.assertBranch(grants, PermissionKeys.OPS_LIBRARY_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO ops_library_items (branch_id, barcode, title, copies)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (branch_id, barcode) DO UPDATE SET title = EXCLUDED.title, copies = EXCLUDED.copies
      RETURNING id, branch_id, barcode, title, copies
      `,
      [input.branchId, input.barcode.trim(), input.title.trim(), input.copies ?? 1],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.library.item.upsert',
      resource: `library:${rows[0].id}`,
      payload: { barcode: input.barcode },
    });
    return rows[0];
  }

  async loanLibraryItem(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: LoanLibraryItemRequest,
  ) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.library);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const items = await ds.query(`SELECT id, branch_id, copies FROM ops_library_items WHERE id = $1`, [
      input.itemId,
    ]);
    if (!items.length) {
      throw new NotFoundException('Library item not found');
    }
    this.assertBranch(grants, PermissionKeys.OPS_LIBRARY_MANAGE, String(items[0].branch_id));
    const onLoan = await ds.query(
      `SELECT COUNT(*)::int AS count FROM ops_library_loans WHERE item_id = $1 AND returned_at IS NULL`,
      [input.itemId],
    );
    if (Number(onLoan[0]?.count ?? 0) >= Number(items[0].copies)) {
      throw new BadRequestException('No copies available');
    }
    const rows = await ds.query(
      `
      INSERT INTO ops_library_loans (item_id, student_id, due_on)
      VALUES ($1, $2, $3::date)
      RETURNING id, item_id, student_id, due_on::text, created_at
      `,
      [input.itemId, input.studentId, input.dueOn ?? null],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.library.loan',
      resource: `library_loan:${rows[0].id}`,
      payload: { studentId: input.studentId },
    });
    return rows[0];
  }

  async listProcurement(tenantId: string, grants: GrantTuple[], branchId?: string) {
    return this.listNamedOps(
      tenantId,
      grants,
      PermissionKeys.OPS_PROCUREMENT_VIEW,
      branchId,
      `
      SELECT id, branch_id, title, amount_minor, currency, notes, status, created_by, approved_by, created_at
      FROM ops_procurement_requests
      `,
      '',
      (row) => ({
        id: row.id,
        branchId: row.branch_id,
        title: row.title,
        amountMinor: Number(row.amount_minor),
        currency: row.currency,
        notes: row.notes,
        status: row.status,
        createdAt: new Date(row.created_at as Date).toISOString(),
      }),
      PolicyFeatureKeys.procurement,
    );
  }

  async createProcurement(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateProcurementRequest,
  ) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.procurement);
    this.assertBranch(grants, PermissionKeys.OPS_PROCUREMENT_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO ops_procurement_requests (branch_id, title, amount_minor, currency, notes, created_by)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, branch_id, title, amount_minor, currency, notes, status, created_at
      `,
      [
        input.branchId,
        input.title.trim(),
        input.amountMinor,
        input.currency ?? 'NGN',
        input.notes ?? null,
        actorId,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.procurement.create',
      resource: `procurement:${rows[0].id}`,
      payload: { amountMinor: input.amountMinor },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      title: rows[0].title,
      amountMinor: Number(rows[0].amount_minor),
      currency: rows[0].currency,
      status: rows[0].status,
      createdAt: new Date(rows[0].created_at as Date).toISOString(),
    };
  }

  async approveProcurement(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    requestId: string,
    decision: 'approved' | 'rejected',
  ) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.procurement);
    if (!hasPermissionGrant(grants, PermissionKeys.OPS_PROCUREMENT_APPROVE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const found = await ds.query(
      `SELECT id, branch_id, created_by, status FROM ops_procurement_requests WHERE id = $1`,
      [requestId],
    );
    if (!found.length) {
      throw new NotFoundException('Procurement request not found');
    }
    this.assertBranch(grants, PermissionKeys.OPS_PROCUREMENT_APPROVE, String(found[0].branch_id));
    if (found[0].created_by === actorId) {
      throw new ForbiddenException('Maker cannot approve their own procurement request');
    }
    if (found[0].status !== 'submitted') {
      throw new BadRequestException('Request is not awaiting approval');
    }
    const rows = await ds.query(
      `
      UPDATE ops_procurement_requests
      SET status = $2, approved_by = $3, updated_at = NOW()
      WHERE id = $1
      RETURNING id, status, amount_minor, title
      `,
      [requestId, decision, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: `ops.procurement.${decision}`,
      resource: `procurement:${requestId}`,
      payload: { decision },
    });
    return rows[0];
  }

  async listWebsitePages(tenantId: string, grants: GrantTuple[]) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.website);
    if (!hasPermissionGrant(grants, PermissionKeys.OPS_WEBSITE_VIEW)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, slug, title, body_text, published, updated_at
      FROM website_pages
      ORDER BY slug ASC
      `,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      bodyText: row.body_text,
      published: Boolean(row.published),
      updatedAt: new Date(row.updated_at as Date).toISOString(),
    }));
  }

  async upsertWebsitePage(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: UpsertWebsitePageRequest,
  ) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.website);
    if (!hasPermissionGrant(grants, PermissionKeys.OPS_WEBSITE_MANAGE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO website_pages (slug, title, body_text, published, updated_by)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (slug) DO UPDATE
        SET title = EXCLUDED.title,
            body_text = EXCLUDED.body_text,
            published = EXCLUDED.published,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
      RETURNING id, slug, title, body_text, published, updated_at
      `,
      [input.slug, input.title.trim(), input.bodyText, input.published ?? true, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'ops.website.upsert',
      resource: `website:${rows[0].id}`,
      payload: { slug: input.slug },
    });
    return {
      id: rows[0].id,
      slug: rows[0].slug,
      title: rows[0].title,
      bodyText: rows[0].body_text,
      published: Boolean(rows[0].published),
      updatedAt: new Date(rows[0].updated_at as Date).toISOString(),
    };
  }

  async listPublishedWebsite(tenantId: string) {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.website);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT slug, title, body_text, updated_at
      FROM website_pages
      WHERE published
      ORDER BY slug ASC
      `,
    );
    return rows.map((row: Record<string, unknown>) => ({
      slug: row.slug,
      title: row.title,
      bodyText: row.body_text,
      updatedAt: new Date(row.updated_at as Date).toISOString(),
    }));
  }

  private async listNamedOps(
    tenantId: string,
    grants: GrantTuple[],
    permission: string,
    branchId: string | undefined,
    selectSql: string,
    alias: string,
    mapRow: (row: Record<string, unknown>) => Record<string, unknown>,
    featureKey?: string,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    if (featureKey) {
      await this.entitlements.assertFeatureEnabled(tenantId, featureKey);
    }
    const scope = this.listScope(grants, permission, branchId);
    if (scope !== 'all' && scope.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    const col = alias ? `${alias}.branch_id` : 'branch_id';
    if (scope !== 'all') {
      params.push(scope);
      where.push(`${col} = ANY($${params.length}::uuid[])`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`${col} = $${params.length}`);
    }
    const rows = await ds.query(
      `${selectSql} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY 2 ASC LIMIT 200`,
      params,
    );
    return rows.map((row: Record<string, unknown>) => mapRow(row));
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

  async listPaymentGroups(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    const scope = this.listScope(grants, PermissionKeys.FEES_STRUCTURES_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const groups = await ds.query(
      `
      SELECT id, branch_id, code, name, description, currency, allow_partial, min_payment_minor,
             active, created_at
      FROM fee_payment_groups
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY name
      LIMIT 200
      `,
      scope === 'all' ? [] : [scope],
    );
    const groupIds = groups.map((row: { id: string }) => row.id);
    const items = groupIds.length
      ? await ds.query(
          `
          SELECT id, group_id, name, amount_minor, sort_order
          FROM fee_payment_group_items
          WHERE group_id = ANY($1::uuid[])
          ORDER BY sort_order ASC, name ASC
          `,
          [groupIds],
        )
      : [];
    const byGroup = new Map<string, Array<Record<string, unknown>>>();
    for (const item of items as Array<Record<string, unknown>>) {
      const key = String(item.group_id);
      const list = byGroup.get(key) ?? [];
      list.push(item);
      byGroup.set(key, list);
    }
    return groups.map((row: Record<string, unknown>) => this.mapPaymentGroup(row, byGroup.get(String(row.id)) ?? []));
  }

  async createPaymentGroup(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateFeePaymentGroupRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    this.assertBranch(grants, PermissionKeys.FEES_STRUCTURES_MANAGE, input.branchId);
    const total = input.items.reduce((sum, item) => sum + item.amountMinor, 0);
    if (input.minPaymentMinor && input.minPaymentMinor > total) {
      throw new BadRequestException('Minimum payment cannot exceed group total');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const code =
      input.code?.trim() ||
      input.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 64) ||
      `fee-${Date.now()}`;
    const rows = await ds.query(
      `
      INSERT INTO fee_payment_groups (
        branch_id, code, name, description, currency, allow_partial, min_payment_minor
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, branch_id, code, name, description, currency, allow_partial, min_payment_minor,
                active, created_at
      `,
      [
        input.branchId,
        code,
        input.name,
        input.description ?? null,
        input.currency,
        input.allowPartial ?? true,
        input.minPaymentMinor ?? 0,
      ],
    );
    const groupId = rows[0].id as string;
    for (const [index, item] of input.items.entries()) {
      await ds.query(
        `
        INSERT INTO fee_payment_group_items (group_id, name, amount_minor, sort_order)
        VALUES ($1, $2, $3, $4)
        `,
        [groupId, item.name, item.amountMinor, item.sortOrder ?? (index + 1) * 10],
      );
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: 'fees.group.create',
      resource: `fee_group:${groupId}`,
      payload: { itemCount: input.items.length, totalAmountMinor: total },
    });
    const listed = await this.listPaymentGroups(tenantId, grants, input.branchId);
    return listed.find((g: { id: string }) => g.id === groupId);
  }

  async assignPaymentGroup(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: AssignFeePaymentGroupRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    this.assertBranch(grants, PermissionKeys.FEES_INVOICES_MANAGE, input.branchId);
    if (input.targetType !== 'branch' && !input.targetId) {
      throw new BadRequestException('Target id is required for this assignment');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const groups = await ds.query(
      `
      SELECT id, branch_id, name, currency, allow_partial, min_payment_minor, active
      FROM fee_payment_groups WHERE id = $1
      `,
      [input.groupId],
    );
    if (!groups.length) {
      throw new NotFoundException('Payment group not found');
    }
    if (String(groups[0].branch_id) !== input.branchId) {
      throw new ForbiddenException('Payment group does not belong to this branch');
    }
    if (!groups[0].active) {
      throw new BadRequestException('Payment group is inactive');
    }
    const items = await ds.query(
      `
      SELECT name, amount_minor
      FROM fee_payment_group_items
      WHERE group_id = $1
      ORDER BY sort_order ASC, name ASC
      `,
      [input.groupId],
    );
    if (!items.length) {
      throw new BadRequestException('Payment group has no items');
    }
    const amountMinor = items.reduce(
      (sum: number, item: { amount_minor: string | number }) => sum + Number(item.amount_minor),
      0,
    );
    const description = `${groups[0].name}: ${items
      .map((item: { name: string }) => item.name)
      .join(', ')}`;
    const students = await this.resolveAssignmentStudents(ds, input);
    if (!students.length) {
      throw new BadRequestException('No students matched this assignment');
    }
    const assignmentRows = await ds.query(
      `
      INSERT INTO fee_payment_assignments (
        group_id, branch_id, target_type, target_id, due_on, created_by
      )
      VALUES ($1, $2, $3, $4, $5::date, $6)
      RETURNING id
      `,
      [
        input.groupId,
        input.branchId,
        input.targetType,
        input.targetType === 'branch' ? null : input.targetId,
        input.dueOn ?? null,
        actorId,
      ],
    );
    const assignmentId = assignmentRows[0].id as string;
    let invoiceCount = 0;
    let totalAmountMinor = 0;
    for (const student of students) {
      const invoiceNumber = await this.nextInvoiceNumber(ds, input.branchId);
      await ds.query(
        `
        INSERT INTO fee_invoices (
          branch_id, student_id, invoice_number, description, amount_minor, currency,
          due_on, group_id, assignment_id, allow_partial, min_payment_minor
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10, $11)
        `,
        [
          input.branchId,
          student.id,
          invoiceNumber,
          description,
          amountMinor,
          groups[0].currency,
          input.dueOn ?? null,
          input.groupId,
          assignmentId,
          Boolean(groups[0].allow_partial),
          Number(groups[0].min_payment_minor ?? 0),
        ],
      );
      invoiceCount += 1;
      totalAmountMinor += amountMinor;
    }
    await ds.query(
      `
      UPDATE fee_payment_assignments
      SET invoice_count = $2, total_amount_minor = $3
      WHERE id = $1
      `,
      [assignmentId, invoiceCount, totalAmountMinor],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'fees.group.assign',
      resource: `fee_assignment:${assignmentId}`,
      payload: {
        groupId: input.groupId,
        targetType: input.targetType,
        invoiceCount,
        totalAmountMinor,
      },
    });
    return {
      id: assignmentId,
      groupId: input.groupId,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      invoiceCount,
      totalAmountMinor,
      dueOn: input.dueOn ?? null,
    };
  }

  private async resolveAssignmentStudents(
    ds: { query: (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]> },
    input: AssignFeePaymentGroupRequest,
  ) {
    if (input.targetType === 'student') {
      const rows = await ds.query(
        `
        SELECT id FROM students
        WHERE id = $1 AND home_branch_id = $2 AND status = 'active'
        `,
        [input.targetId, input.branchId],
      );
      return rows.map((row) => ({ id: String(row.id) }));
    }
    if (input.targetType === 'class') {
      const rows = await ds.query(
        `
        SELECT DISTINCT s.id
        FROM students s
        INNER JOIN student_enrollments e ON e.student_id = s.id AND e.status = 'active'
        WHERE e.class_id = $1 AND s.home_branch_id = $2 AND s.status = 'active'
        `,
        [input.targetId, input.branchId],
      );
      return rows.map((row) => ({ id: String(row.id) }));
    }
    if (input.targetType === 'section') {
      const rows = await ds.query(
        `
        SELECT DISTINCT s.id
        FROM students s
        INNER JOIN student_enrollments e ON e.student_id = s.id AND e.status = 'active'
        INNER JOIN academic_classes c ON c.id = e.class_id
        WHERE c.section_id = $1 AND s.home_branch_id = $2 AND s.status = 'active'
        `,
        [input.targetId, input.branchId],
      );
      return rows.map((row) => ({ id: String(row.id) }));
    }
    const rows = await ds.query(
      `
      SELECT id FROM students
      WHERE home_branch_id = $1 AND status = 'active'
      `,
      [input.branchId],
    );
    return rows.map((row) => ({ id: String(row.id) }));
  }

  private mapPaymentGroup(row: Record<string, unknown>, items: Array<Record<string, unknown>>) {
    const mappedItems = items.map((item) => ({
      id: item.id,
      name: item.name,
      amountMinor: Number(item.amount_minor),
      sortOrder: Number(item.sort_order ?? 0),
    }));
    return {
      id: row.id,
      branchId: row.branch_id,
      code: row.code,
      name: row.name,
      description: row.description,
      currency: row.currency,
      allowPartial: Boolean(row.allow_partial),
      minPaymentMinor: Number(row.min_payment_minor ?? 0),
      active: Boolean(row.active),
      totalAmountMinor: mappedItems.reduce((sum, item) => sum + item.amountMinor, 0),
      items: mappedItems,
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }

  /** FLD-01/02: inspector field visits with INV-08 geofence revalidation on sync. */
  async listFieldInspectionVisits(
    tenantId: string,
    grants: GrantTuple[],
    branchId?: string,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (!hasPermissionGrant(grants, PermissionKeys.FIELD_VISITS_VIEW)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const accessible = resolveAccessibleScopeIds(grants, PermissionKeys.FIELD_VISITS_VIEW, 'branch');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (branchId) {
      if (accessible !== 'all' && !accessible.includes(branchId)) {
        throw new ForbiddenException('Branch access denied');
      }
      params.push(branchId);
      where.push(`branch_id = $${params.length}`);
    } else if (accessible !== 'all') {
      params.push(accessible);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    const rows = await ds.query(
      `
      SELECT id, branch_id, visited_on::text, inspector_name, score_percent, notes,
             latitude, longitude, within_geofence, offline_synced, created_at
      FROM field_inspection_visits
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY visited_on DESC, created_at DESC
      LIMIT 200
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: String(row.id),
      branchId: String(row.branch_id),
      visitedOn: String(row.visited_on).slice(0, 10),
      inspectorName: String(row.inspector_name),
      scorePercent: row.score_percent == null ? null : Number(row.score_percent),
      notes: row.notes ? String(row.notes) : null,
      latitude: row.latitude == null ? null : Number(row.latitude),
      longitude: row.longitude == null ? null : Number(row.longitude),
      withinGeofence: row.within_geofence == null ? null : Boolean(row.within_geofence),
      offlineSynced: Boolean(row.offline_synced),
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async recordFieldInspectionVisit(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: RecordFieldVisitRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (!hasPermissionGrant(grants, PermissionKeys.FIELD_VISITS_MANAGE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (!grantAllows(grants, PermissionKeys.FIELD_VISITS_MANAGE, 'branch', input.branchId)) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const withinGeofence = await this.evaluateGeofence(
      ds,
      input.branchId,
      input.latitude,
      input.longitude,
    );
    if (withinGeofence === false) {
      throw new ForbiddenException('Visit location is outside configured geofence');
    }
    const rows = await ds.query(
      `
      INSERT INTO field_inspection_visits (
        branch_id, visited_on, inspector_name, score_percent, notes,
        latitude, longitude, within_geofence, offline_synced, created_by
      )
      VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING id, branch_id, visited_on::text, inspector_name, score_percent, notes,
                latitude, longitude, within_geofence, offline_synced, created_at
      `,
      [
        input.branchId,
        input.visitedOn ?? null,
        input.inspectorName,
        input.scorePercent ?? null,
        input.notes ?? null,
        input.latitude ?? null,
        input.longitude ?? null,
        withinGeofence,
        Boolean(input.offlineSynced),
        actorId,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'field.visit.record',
      resource: `field_visit:${rows[0].id}`,
      scope: `branch:${input.branchId}`,
      payload: { offlineSynced: Boolean(input.offlineSynced), withinGeofence },
    });
    const row = rows[0] as Record<string, unknown>;
    return {
      id: String(row.id),
      branchId: String(row.branch_id),
      visitedOn: String(row.visited_on).slice(0, 10),
      inspectorName: String(row.inspector_name),
      scorePercent: row.score_percent == null ? null : Number(row.score_percent),
      notes: row.notes ? String(row.notes) : null,
      latitude: row.latitude == null ? null : Number(row.latitude),
      longitude: row.longitude == null ? null : Number(row.longitude),
      withinGeofence: row.within_geofence == null ? null : Boolean(row.within_geofence),
      offlineSynced: Boolean(row.offline_synced),
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }

  private mapInvoice(row: Record<string, unknown>) {
    const amountMinor = Number(row.amount_minor);
    const paidMinor =
      row.paid_minor == null ? 0 : Number(row.paid_minor);
    return {
      id: row.id,
      branchId: row.branch_id,
      studentId: row.student_id,
      invoiceNumber: row.invoice_number,
      description: row.description,
      amountMinor,
      paidMinor,
      outstandingMinor: Math.max(amountMinor - paidMinor, 0),
      currency: row.currency,
      status: row.status,
      issuedOn: String(row.issued_on).slice(0, 10),
      dueOn: row.due_on ? String(row.due_on).slice(0, 10) : null,
      groupId: row.group_id ?? null,
      assignmentId: row.assignment_id ?? null,
      allowPartial: row.allow_partial == null ? true : Boolean(row.allow_partial),
      minPaymentMinor: Number(row.min_payment_minor ?? 0),
    };
  }
}
