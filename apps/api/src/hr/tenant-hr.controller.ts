import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { AssignStaffRoleRequestSchema, CreateStaffRequestSchema } from '@plentywise/contracts';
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

  @Get('roles')
  @RequirePermission(PermissionKeys.HR_STAFF_VIEW)
  listRoles() {
    return this.hr.listRoles(getRequestTenant()!.tenantId);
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

  @Get('reports/staff')
  @RequirePermission(PermissionKeys.HR_REPORTS_EXPORT)
  staffReport(@CurrentStaff() actor: StaffActor) {
    return this.hr.staffReport(getRequestTenant()!.tenantId, actor.grants);
  }
}
