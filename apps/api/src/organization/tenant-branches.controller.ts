import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { CreateBranchRequestSchema } from '@plentywise/contracts';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { BranchService } from './branch.service';

@Controller('tenant/branches')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantBranchesController {
  constructor(private readonly branches: BranchService) {}

  @Get()
  @RequirePermission(PermissionKeys.ORGANIZATION_BRANCHES_VIEW)
  list(@CurrentStaff() actor: StaffActor) {
    const tenant = getRequestTenant()!;
    return this.branches.list(tenant.tenantId, actor.grants);
  }

  @Post()
  @RequirePermission(PermissionKeys.ORGANIZATION_BRANCHES_CREATE)
  create(@Body() body: unknown) {
    const tenant = getRequestTenant()!;
    const input = CreateBranchRequestSchema.parse(body);
    return this.branches.create(tenant.tenantId, input);
  }
}
