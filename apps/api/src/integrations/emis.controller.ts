import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { EmisService } from './emis.service';

@Controller('tenant/integrations/emis')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class EmisController {
  constructor(private readonly emis: EmisService) {}

  @Get('export')
  @RequirePermission(PermissionKeys.INTEGRATIONS_EMIS_EXPORT)
  export(@CurrentStaff() actor: StaffActor, @Query('format') format: string | undefined) {
    const tenant = getRequestTenant()!;
    const fmt = format === 'csv' ? 'csv' : 'json';
    return this.emis.exportAggregates(tenant.tenantId, actor.id, actor.grants, fmt);
  }
}
