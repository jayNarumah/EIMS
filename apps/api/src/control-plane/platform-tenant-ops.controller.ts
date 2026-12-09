import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  CreateBranchRequestSchema,
  UpdateSettingRequestSchema,
} from '@plentywise/contracts';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import type { PlatformActor } from '../auth/request-user';
import { EntitlementService } from '../entitlements/entitlement.service';
import { BranchService } from '../organization/branch.service';
import { TenantSettingsService } from '../settings/tenant-settings.service';

@Controller('platform/tenants/:tenantId')
@UseGuards(AuthGuard, PermissionsGuard)
export class PlatformTenantOpsController {
  constructor(
    private readonly entitlements: EntitlementService,
    private readonly branches: BranchService,
    private readonly settings: TenantSettingsService,
  ) {}

  @Get('entitlements')
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_VIEW)
  getEntitlements(@Param('tenantId') tenantId: string) {
    return this.entitlements.resolve(tenantId);
  }

  @Get('branches')
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_VIEW)
  listBranches(@Param('tenantId') tenantId: string) {
    return this.branches.list(tenantId);
  }

  @Post('branches')
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_CREATE)
  createBranch(@Param('tenantId') tenantId: string, @Body() body: unknown) {
    const input = CreateBranchRequestSchema.parse(body);
    return this.branches.create(tenantId, input);
  }

  @Get('settings')
  @RequirePermission(PermissionKeys.PLATFORM_SETTINGS_VIEW)
  listSettings(@Param('tenantId') tenantId: string) {
    return this.settings.list(tenantId);
  }

  @Put('settings/:key')
  @RequirePermission(PermissionKeys.PLATFORM_SETTINGS_UPDATE)
  updateSetting(
    @Param('tenantId') tenantId: string,
    @Param('key') key: string,
    @Body() body: unknown,
    @CurrentUser() actor: PlatformActor,
  ) {
    const input = UpdateSettingRequestSchema.parse(body);
    return this.settings.update(tenantId, key, input.value, actor.id, {
      valueType: input.valueType,
      scopeType: input.scopeType,
      scopeId: input.scopeId,
    });
  }
}
