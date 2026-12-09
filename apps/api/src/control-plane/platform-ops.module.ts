import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { OrganizationModule } from '../organization/organization.module';
import { SettingsModule } from '../settings/settings.module';
import { PlatformTenantOpsController } from './platform-tenant-ops.controller';

@Module({
  imports: [AuthModule, EntitlementsModule, OrganizationModule, SettingsModule],
  controllers: [PlatformTenantOpsController],
})
export class PlatformOpsModule {}
