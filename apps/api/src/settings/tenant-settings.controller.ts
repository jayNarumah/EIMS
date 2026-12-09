import { Body, Controller, Get, Param, Put, Query, Req, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { UpdateSettingRequestSchema } from '@plentywise/contracts';
import type { Request } from 'express';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { StaffAuthGuard, getStaffActor } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import { TenantSettingsService } from './tenant-settings.service';

@Controller('tenant/settings')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantSettingsController {
  constructor(private readonly settings: TenantSettingsService) {}

  @Get()
  @RequirePermission(PermissionKeys.SETTINGS_VALUES_VIEW)
  list() {
    const tenant = getRequestTenant()!;
    return this.settings.list(tenant.tenantId);
  }

  @Get(':key/chain')
  @RequirePermission(PermissionKeys.SETTINGS_VALUES_VIEW)
  chain(
    @Param('key') key: string,
    @Query('scopeType') scopeType?: string,
    @Query('scopeId') scopeId?: string,
  ) {
    const tenant = getRequestTenant()!;
    return this.settings.resolveChain(
      tenant.tenantId,
      key,
      scopeType ?? 'tenant',
      scopeId ?? null,
    );
  }

  @Get(':key')
  @RequirePermission(PermissionKeys.SETTINGS_VALUES_VIEW)
  resolve(
    @Param('key') key: string,
    @Query('scopeType') scopeType?: string,
    @Query('scopeId') scopeId?: string,
  ) {
    const tenant = getRequestTenant()!;
    return this.settings.resolve(tenant.tenantId, key, scopeType ?? 'tenant', scopeId ?? null);
  }

  @Put(':key')
  @RequirePermission(PermissionKeys.SETTINGS_VALUES_UPDATE)
  update(
    @Param('key') key: string,
    @Body() body: unknown,
    @Req() req: Request & Record<string, unknown>,
  ) {
    const tenant = getRequestTenant()!;
    const actor = getStaffActor(req);
    const input = UpdateSettingRequestSchema.parse(body);
    return this.settings.update(tenant.tenantId, key, input.value, actor.id, {
      valueType: input.valueType,
      scopeType: input.scopeType,
      scopeId: input.scopeId,
    });
  }
}
