import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { UpdateSettingRequestSchema } from '@plentywise/contracts';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import type { PlatformActor } from '../auth/request-user';
import { PlatformSettingsService } from './platform-settings.service';

@Controller('platform/settings')
@UseGuards(AuthGuard, PermissionsGuard)
export class PlatformSettingsController {
  constructor(private readonly settings: PlatformSettingsService) {}

  @Get()
  @RequirePermission(PermissionKeys.PLATFORM_SETTINGS_VIEW)
  list() {
    return this.settings.list();
  }

  @Get(':key')
  @RequirePermission(PermissionKeys.PLATFORM_SETTINGS_VIEW)
  get(@Param('key') key: string) {
    return this.settings.get(key);
  }

  @Put(':key')
  @RequirePermission(PermissionKeys.PLATFORM_SETTINGS_UPDATE)
  update(@Param('key') key: string, @Body() body: unknown, @CurrentUser() actor: PlatformActor) {
    const input = UpdateSettingRequestSchema.parse(body);
    return this.settings.update(key, input.value, actor.id, input.valueType);
  }
}
