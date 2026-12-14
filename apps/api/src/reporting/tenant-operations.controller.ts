import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  CreateExpenseClaimRequestSchema,
  AssignFeePaymentGroupRequestSchema,
  CreateFeeInvoiceRequestSchema,
  CreateFeePaymentGroupRequestSchema,
  CreateFeeStructureRequestSchema,
  CreateGeofenceZoneRequestSchema,
  CreateBankStatementRequestSchema,
  CreateJournalEntryRequestSchema,
  CreatePayrollRunRequestSchema,
  MatchBankStatementLineRequestSchema,
  BulkClassAttendanceRequestSchema,
  RecordAttendanceEventRequestSchema,
  RecordFieldVisitRequestSchema,
  RecordFeePaymentRequestSchema,
  SelfAttendanceRequestSchema,
  RecordInventoryMovementRequestSchema,
  AssignTransportStudentRequestSchema,
  AllocateHostelBedRequestSchema,
  CreateClinicVisitRequestSchema,
  CreateProcurementRequestSchema,
  LoanLibraryItemRequestSchema,
  UpsertHostelRoomRequestSchema,
  UpsertInstitutionPaymentMethodRequestSchema,
  UpsertInventoryItemRequestSchema,
  UpsertLibraryItemRequestSchema,
  UpsertTransportRouteRequestSchema,
  UpsertTransportVehicleRequestSchema,
  UpsertWebsitePageRequestSchema,
} from '@plentywise/contracts';
import { RequireAnyPermission, RequirePermission } from '../auth/permissions.decorator';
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
  @RequireAnyPermission(
    PermissionKeys.ATTENDANCE_RECORDS_VIEW,
    PermissionKeys.ATTENDANCE_SELF_CHECKIN,
    PermissionKeys.ATTENDANCE_SELF_CHECKOUT,
  )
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
      actor.id,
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

  @Post('attendance/class')
  @RequirePermission(PermissionKeys.ATTENDANCE_STUDENTS_RECORD)
  recordClassAttendance(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.recordClassAttendance(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      BulkClassAttendanceRequestSchema.parse(body),
    );
  }

  @Post('attendance/self/check-in')
  @RequirePermission(PermissionKeys.ATTENDANCE_SELF_CHECKIN)
  selfCheckIn(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = SelfAttendanceRequestSchema.parse(body);
    return this.operations.recordSelfAttendance(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      'check_in',
      input,
    );
  }

  @Post('attendance/self/check-out')
  @RequirePermission(PermissionKeys.ATTENDANCE_SELF_CHECKOUT)
  selfCheckOut(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = SelfAttendanceRequestSchema.parse(body);
    return this.operations.recordSelfAttendance(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      'check_out',
      input,
    );
  }

  @Get('attendance/geofences')
  @RequireAnyPermission(
    PermissionKeys.ATTENDANCE_RECORDS_VIEW,
    PermissionKeys.ATTENDANCE_SELF_CHECKIN,
    PermissionKeys.ATTENDANCE_SELF_CHECKOUT,
    PermissionKeys.ATTENDANCE_ZONES_CONFIGURE,
  )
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
  @RequireAnyPermission(
    PermissionKeys.FEES_PAYMENTS_RECORD,
    PermissionKeys.FEES_INVOICES_MANAGE,
  )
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

  @Get('fees/methods')
  @RequirePermission(PermissionKeys.FEES_METHODS_VIEW)
  listPaymentMethods(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listPaymentMethods(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('fees/methods')
  @RequirePermission(PermissionKeys.FEES_METHODS_MANAGE)
  upsertPaymentMethod(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.upsertPaymentMethod(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      UpsertInstitutionPaymentMethodRequestSchema.parse(body),
    );
  }

  @Get('fees/groups')
  @RequirePermission(PermissionKeys.FEES_STRUCTURES_VIEW)
  listPaymentGroups(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listPaymentGroups(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('fees/groups')
  @RequirePermission(PermissionKeys.FEES_STRUCTURES_MANAGE)
  createPaymentGroup(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.createPaymentGroup(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateFeePaymentGroupRequestSchema.parse(body),
    );
  }

  @Post('fees/groups/assign')
  @RequirePermission(PermissionKeys.FEES_INVOICES_MANAGE)
  assignPaymentGroup(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.assignPaymentGroup(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      AssignFeePaymentGroupRequestSchema.parse(body),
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

  @Get('accounting/bank-statements')
  @RequirePermission(PermissionKeys.ACCOUNTING_BANK_RECON_VIEW)
  listBankStatements(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.operations.listBankStatements(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Get('accounting/bank-statements/:statementId')
  @RequirePermission(PermissionKeys.ACCOUNTING_BANK_RECON_VIEW)
  getBankStatement(
    @CurrentStaff() actor: StaffActor,
    @Param('statementId') statementId: string,
  ) {
    return this.operations.getBankStatement(
      getRequestTenant()!.tenantId,
      actor.grants,
      statementId,
    );
  }

  @Post('accounting/bank-statements')
  @RequirePermission(PermissionKeys.ACCOUNTING_BANK_RECON_MANAGE)
  createBankStatement(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.createBankStatement(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateBankStatementRequestSchema.parse(body),
    );
  }

  @Post('accounting/bank-statements/lines/:lineId/match')
  @RequirePermission(PermissionKeys.ACCOUNTING_BANK_RECON_MANAGE)
  matchBankLine(
    @CurrentStaff() actor: StaffActor,
    @Param('lineId') lineId: string,
    @Body() body: unknown,
  ) {
    return this.operations.matchBankStatementLine(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      lineId,
      MatchBankStatementLineRequestSchema.parse(body),
    );
  }

  @Post('accounting/bank-statements/:statementId/complete')
  @RequirePermission(PermissionKeys.ACCOUNTING_BANK_RECON_MANAGE)
  completeBankStatement(
    @CurrentStaff() actor: StaffActor,
    @Param('statementId') statementId: string,
  ) {
    return this.operations.completeBankStatement(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      statementId,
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

  @Get('payroll/runs/:runId/payslips')
  @RequirePermission(PermissionKeys.PAYROLL_PAYSLIPS_VIEW)
  listPayslips(@CurrentStaff() actor: StaffActor, @Param('runId') runId: string) {
    return this.operations.listPayslips(getRequestTenant()!.tenantId, actor.grants, runId);
  }

  @Get('payroll/runs/:runId/payslips/:itemId/pdf')
  @RequirePermission(PermissionKeys.PAYROLL_PAYSLIPS_VIEW)
  async getPayslipPdf(
    @CurrentStaff() actor: StaffActor,
    @Param('runId') runId: string,
    @Param('itemId') itemId: string,
  ) {
    const tenant = getRequestTenant()!;
    const { buffer, filename } = await this.operations.getPayslipPdf(
      tenant.tenantId,
      actor.grants,
      runId,
      itemId,
      tenant.primaryHostname || '',
      tenant.slug,
    );
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${filename}"`,
    });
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

  @Get('ops/transport/vehicles')
  @RequirePermission(PermissionKeys.OPS_TRANSPORT_VIEW)
  listVehicles(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.operations.listTransportVehicles(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('ops/transport/vehicles')
  @RequirePermission(PermissionKeys.OPS_TRANSPORT_MANAGE)
  upsertVehicle(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.upsertTransportVehicle(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      UpsertTransportVehicleRequestSchema.parse(body),
    );
  }

  @Get('ops/transport/routes')
  @RequirePermission(PermissionKeys.OPS_TRANSPORT_VIEW)
  listRoutes(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.operations.listTransportRoutes(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('ops/transport/routes')
  @RequirePermission(PermissionKeys.OPS_TRANSPORT_MANAGE)
  upsertRoute(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.upsertTransportRoute(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      UpsertTransportRouteRequestSchema.parse(body),
    );
  }

  @Get('ops/transport/assignments')
  @RequirePermission(PermissionKeys.OPS_TRANSPORT_VIEW)
  listAssignments(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('routeId') routeId?: string,
  ) {
    return this.operations.listTransportAssignments(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
      routeId,
    );
  }

  @Post('ops/transport/assignments')
  @RequirePermission(PermissionKeys.OPS_TRANSPORT_MANAGE)
  assignStudent(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.assignTransportStudent(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      AssignTransportStudentRequestSchema.parse(body),
    );
  }

  @Get('ops/hostel/rooms')
  @RequirePermission(PermissionKeys.OPS_HOSTEL_VIEW)
  listHostel(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.operations.listHostelRooms(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('ops/hostel/rooms')
  @RequirePermission(PermissionKeys.OPS_HOSTEL_MANAGE)
  upsertHostel(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.upsertHostelRoom(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      UpsertHostelRoomRequestSchema.parse(body),
    );
  }

  @Post('ops/hostel/allocations')
  @RequirePermission(PermissionKeys.OPS_HOSTEL_MANAGE)
  allocateHostel(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.allocateHostel(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      AllocateHostelBedRequestSchema.parse(body),
    );
  }

  @Get('ops/clinic/visits')
  @RequirePermission(PermissionKeys.OPS_CLINIC_VIEW)
  listClinic(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.operations.listClinicVisits(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('ops/clinic/visits')
  @RequirePermission(PermissionKeys.OPS_CLINIC_MANAGE)
  createClinic(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.createClinicVisit(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateClinicVisitRequestSchema.parse(body),
    );
  }

  @Get('ops/library/items')
  @RequirePermission(PermissionKeys.OPS_LIBRARY_VIEW)
  listLibrary(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.operations.listLibraryItems(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('ops/library/items')
  @RequirePermission(PermissionKeys.OPS_LIBRARY_MANAGE)
  upsertLibrary(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.upsertLibraryItem(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      UpsertLibraryItemRequestSchema.parse(body),
    );
  }

  @Post('ops/library/loans')
  @RequirePermission(PermissionKeys.OPS_LIBRARY_MANAGE)
  loanLibrary(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.loanLibraryItem(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      LoanLibraryItemRequestSchema.parse(body),
    );
  }

  @Get('ops/procurement')
  @RequirePermission(PermissionKeys.OPS_PROCUREMENT_VIEW)
  listProcurement(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.operations.listProcurement(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('ops/procurement')
  @RequirePermission(PermissionKeys.OPS_PROCUREMENT_MANAGE)
  createProcurement(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.createProcurement(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateProcurementRequestSchema.parse(body),
    );
  }

  @Post('ops/procurement/:requestId/decision')
  @RequirePermission(PermissionKeys.OPS_PROCUREMENT_APPROVE)
  decideProcurement(
    @CurrentStaff() actor: StaffActor,
    @Param('requestId') requestId: string,
    @Body() body: unknown,
  ) {
    const decision = (body as { decision?: string })?.decision;
    if (decision !== 'approved' && decision !== 'rejected') {
      throw new BadRequestException('decision must be approved or rejected');
    }
    return this.operations.approveProcurement(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      requestId,
      decision,
    );
  }

  @Get('ops/website/pages')
  @RequirePermission(PermissionKeys.OPS_WEBSITE_VIEW)
  listWebsite(@CurrentStaff() actor: StaffActor) {
    return this.operations.listWebsitePages(getRequestTenant()!.tenantId, actor.grants);
  }

  @Post('ops/website/pages')
  @RequirePermission(PermissionKeys.OPS_WEBSITE_MANAGE)
  upsertWebsite(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.upsertWebsitePage(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      UpsertWebsitePageRequestSchema.parse(body),
    );
  }

  @Get('ops/field-visits')
  @RequirePermission(PermissionKeys.FIELD_VISITS_VIEW)
  listFieldVisits(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.operations.listFieldInspectionVisits(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('ops/field-visits')
  @RequirePermission(PermissionKeys.FIELD_VISITS_MANAGE)
  recordFieldVisit(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.operations.recordFieldInspectionVisit(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      RecordFieldVisitRequestSchema.parse(body),
    );
  }
}
