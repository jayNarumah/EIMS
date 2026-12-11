import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  CreateExpenseClaimRequestSchema,
  CreateFeeInvoiceRequestSchema,
  CreateFeeStructureRequestSchema,
  CreateGeofenceZoneRequestSchema,
  CreateJournalEntryRequestSchema,
  CreatePayrollRunRequestSchema,
  RecordAttendanceEventRequestSchema,
  RecordFeePaymentRequestSchema,
  RecordInventoryMovementRequestSchema,
  UpsertInventoryItemRequestSchema,
} from '@plentywise/contracts';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { OperationsService } from './operations.service';

@Controller('tenant')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantOperationsController {
  constructor(private readonly operations: OperationsService) {}

  @Get('attendance/events')
  @RequirePermission(PermissionKeys.ATTENDANCE_RECORDS_VIEW)
  listAttendance(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('subjectId') subjectId?: string,
    @Query('subjectType') subjectType?: string,
  ) {
    return this.operations.listAttendanceEvents(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
      { subjectId, subjectType },
    );
  }

  @Post('attendance/events')
  @RequirePermission(PermissionKeys.ATTENDANCE_STUDENTS_RECORD)
  recordAttendance(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = RecordAttendanceEventRequestSchema.parse(body);
    return this.operations.recordAttendance(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Get('attendance/geofences')
  @RequirePermission(PermissionKeys.ATTENDANCE_RECORDS_VIEW)
  listGeofences(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listGeofenceZones(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('attendance/geofences')
  @RequirePermission(PermissionKeys.ATTENDANCE_ZONES_CONFIGURE)
  createGeofence(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateGeofenceZoneRequestSchema.parse(body);
    return this.operations.createGeofenceZone(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Get('fees/invoices')
  @RequirePermission(PermissionKeys.FEES_INVOICES_VIEW)
  listInvoices(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listFeeInvoices(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('fees/invoices')
  @RequirePermission(PermissionKeys.FEES_INVOICES_MANAGE)
  createInvoice(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateFeeInvoiceRequestSchema.parse(body);
    return this.operations.createFeeInvoice(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Post('fees/payments')
  @RequirePermission(PermissionKeys.FEES_PAYMENTS_RECORD)
  recordPayment(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = RecordFeePaymentRequestSchema.parse(body);
    return this.operations.recordFeePayment(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Get('fees/structures')
  @RequirePermission(PermissionKeys.FEES_STRUCTURES_VIEW)
  listStructures(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listFeeStructures(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('fees/structures')
  @RequirePermission(PermissionKeys.FEES_STRUCTURES_MANAGE)
  createStructure(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.createFeeStructure(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateFeeStructureRequestSchema.parse(body),
    );
  }

  @Get('expenses/claims')
  @RequirePermission(PermissionKeys.EXPENSES_CLAIMS_VIEW)
  listExpenses(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listExpenseClaims(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('expenses/claims')
  @RequirePermission(PermissionKeys.EXPENSES_CLAIMS_MANAGE)
  createExpense(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.createExpenseClaim(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateExpenseClaimRequestSchema.parse(body),
    );
  }

  @Post('expenses/claims/:claimId/approve')
  @RequirePermission(PermissionKeys.EXPENSES_CLAIMS_APPROVE)
  approveExpense(@CurrentStaff() actor: StaffActor, @Param('claimId') claimId: string) {
    return this.operations.approveExpenseClaim(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      claimId,
    );
  }

  @Get('accounting/journals')
  @RequirePermission(PermissionKeys.ACCOUNTING_JOURNALS_VIEW)
  listJournals(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listJournalEntries(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('accounting/journals')
  @RequirePermission(PermissionKeys.ACCOUNTING_JOURNALS_MANAGE)
  createJournal(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateJournalEntryRequestSchema.parse(body);
    return this.operations.createJournalEntry(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Get('payroll/runs')
  @RequirePermission(PermissionKeys.PAYROLL_RUNS_VIEW)
  listPayroll(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listPayrollRuns(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('payroll/runs')
  @RequirePermission(PermissionKeys.PAYROLL_RUNS_MANAGE)
  createPayroll(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreatePayrollRunRequestSchema.parse(body);
    return this.operations.createPayrollRun(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Post('payroll/runs/:runId/approve')
  @RequirePermission(PermissionKeys.PAYROLL_RUNS_APPROVE)
  approvePayroll(@CurrentStaff() actor: StaffActor, @Param('runId') runId: string) {
    return this.operations.approvePayrollRun(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      runId,
    );
  }

  @Get('ops/inventory/items')
  @RequirePermission(PermissionKeys.OPS_INVENTORY_VIEW)
  listInventory(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listInventoryItems(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('ops/inventory/items')
  @RequirePermission(PermissionKeys.OPS_INVENTORY_MANAGE)
  upsertItem(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = UpsertInventoryItemRequestSchema.parse(body);
    return this.operations.upsertInventoryItem(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Post('ops/inventory/movements')
  @RequirePermission(PermissionKeys.OPS_INVENTORY_MANAGE)
  recordMovement(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = RecordInventoryMovementRequestSchema.parse(body);
    return this.operations.recordInventoryMovement(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }
}
