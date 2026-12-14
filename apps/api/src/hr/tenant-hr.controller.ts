import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  AssignStaffRoleRequestSchema,
  CreateCustomRoleRequestSchema,
  CreateHrApplicationRequestSchema,
  CreateHrVacancyRequestSchema,
  CreateStaffRequestSchema,
  ExitStaffRequestSchema,
  HireHrApplicationRequestSchema,
  UpdateStaffRequestSchema,
} from '@plentywise/contracts';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { HrService } from './hr.service';

@Controller('tenant/hr')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantHrController {
  constructor(private readonly hr: HrService) {}

  @Get('staff')
  @RequirePermission(PermissionKeys.HR_STAFF_VIEW)
  listStaff(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('employmentStatus') employmentStatus?: string,
  ) {
    return this.hr.listStaff(getRequestTenant()!.tenantId, actor.grants, {
      branchId,
      employmentStatus,
    });
  }

  @Post('staff')
  @RequirePermission(PermissionKeys.HR_STAFF_MANAGE)
  createStaff(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateStaffRequestSchema.parse(body);
    return this.hr.createStaff(getRequestTenant()!.tenantId, actor.id, actor.grants, input);
  }

  @Put('staff/:staffId')
  @RequirePermission(PermissionKeys.HR_STAFF_MANAGE)
  updateStaff(
    @CurrentStaff() actor: StaffActor,
    @Param('staffId') staffId: string,
    @Body() body: unknown,
  ) {
    const input = UpdateStaffRequestSchema.parse(body);
    return this.hr.updateStaff(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      staffId,
      input,
    );
  }

  @Get('roles')
  @RequirePermission(PermissionKeys.HR_STAFF_VIEW)
  listRoles() {
    return this.hr.listRoles(getRequestTenant()!.tenantId);
  }

  @Get('permissions')
  @RequirePermission(PermissionKeys.HR_ROLES_MANAGE)
  listPermissions(@CurrentStaff() actor: StaffActor) {
    return this.hr.listPermissionCatalog(getRequestTenant()!.tenantId, actor.grants);
  }

  @Post('roles')
  @RequirePermission(PermissionKeys.HR_ROLES_MANAGE)
  createCustomRole(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateCustomRoleRequestSchema.parse(body);
    return this.hr.createCustomRole(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Get('staff/:staffId/roles')
  @RequirePermission(PermissionKeys.HR_STAFF_VIEW)
  listAssignments(@CurrentStaff() actor: StaffActor, @Param('staffId') staffId: string) {
    return this.hr.listAssignments(getRequestTenant()!.tenantId, actor.grants, staffId);
  }

  @Post('staff/:staffId/roles')
  @RequirePermission(PermissionKeys.HR_ROLES_ASSIGN)
  assignRole(
    @CurrentStaff() actor: StaffActor,
    @Param('staffId') staffId: string,
    @Body() body: unknown,
  ) {
    const input = AssignStaffRoleRequestSchema.parse(body);
    return this.hr.assignRole(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      staffId,
      input,
    );
  }

  @Delete('staff/:staffId/roles/:assignmentId')
  @RequirePermission(PermissionKeys.HR_ROLES_ASSIGN)
  revokeRole(
    @CurrentStaff() actor: StaffActor,
    @Param('staffId') staffId: string,
    @Param('assignmentId') assignmentId: string,
  ) {
    return this.hr.revokeRole(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      staffId,
      assignmentId,
    );
  }

  @Get('vacancies')
  @RequirePermission(PermissionKeys.HR_RECRUITMENT_VIEW)
  listVacancies(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.hr.listVacancies(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('vacancies')
  @RequirePermission(PermissionKeys.HR_RECRUITMENT_MANAGE)
  createVacancy(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.hr.createVacancy(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateHrVacancyRequestSchema.parse(body),
    );
  }

  @Get('vacancies/:vacancyId/applications')
  @RequirePermission(PermissionKeys.HR_RECRUITMENT_VIEW)
  listApplications(@CurrentStaff() actor: StaffActor, @Param('vacancyId') vacancyId: string) {
    return this.hr.listApplications(getRequestTenant()!.tenantId, actor.grants, vacancyId);
  }

  @Post('applications')
  @RequirePermission(PermissionKeys.HR_RECRUITMENT_MANAGE)
  createApplication(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.hr.createApplication(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateHrApplicationRequestSchema.parse(body),
    );
  }

  @Post('applications/hire')
  @RequirePermission(PermissionKeys.HR_RECRUITMENT_MANAGE)
  hire(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.hr.hireApplication(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      HireHrApplicationRequestSchema.parse(body),
    );
  }

  @Post('staff/:staffId/exit')
  @RequirePermission(PermissionKeys.HR_EXIT_MANAGE)
  exitStaff(
    @CurrentStaff() actor: StaffActor,
    @Param('staffId') staffId: string,
    @Body() body: unknown,
  ) {
    return this.hr.exitStaff(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      staffId,
      ExitStaffRequestSchema.parse(body),
    );
  }

  @Get('reports/staff')
  @RequirePermission(PermissionKeys.HR_REPORTS_EXPORT)
  staffReport(@CurrentStaff() actor: StaffActor) {
    return this.hr.staffReport(getRequestTenant()!.tenantId, actor.grants);
  }
}
