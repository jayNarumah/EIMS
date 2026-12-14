import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { PlatformSettingsController } from './platform-settings.controller';
import { PlatformSettingsService } from './platform-settings.service';
import { TenantBrandingController } from './tenant-branding.controller';
import { TenantBrandingService } from './tenant-branding.service';
import { TenantSettingsController } from './tenant-settings.controller';
import { TenantSettingsService } from './tenant-settings.service';

@Module({
  imports: [DatabaseModule, AuthModule, TenancyModule, TenantAuthModule],
  controllers: [PlatformSettingsController, TenantSettingsController, TenantBrandingController],
  providers: [PlatformSettingsService, TenantSettingsService, TenantBrandingService],
  exports: [PlatformSettingsService, TenantSettingsService, TenantBrandingService],
})
export class SettingsModule {}
