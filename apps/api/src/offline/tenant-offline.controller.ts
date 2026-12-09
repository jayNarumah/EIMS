import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { OfflineSyncRequestSchema } from '@plentywise/contracts';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { OfflineSyncService } from './offline-sync.service';

@Controller('tenant/offline')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantOfflineController {
  constructor(private readonly offline: OfflineSyncService) {}

  @Post('sync')
  @RequirePermission(PermissionKeys.OFFLINE_SYNC)
  sync(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.offline.sync(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      OfflineSyncRequestSchema.parse(body),
    );
  }
}
