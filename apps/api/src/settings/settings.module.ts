import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { PlatformSettingsController } from './platform-settings.controller';
import { PlatformSettingsService } from './platform-settings.service';
import { TenantSettingsController } from './tenant-settings.controller';
import { TenantSettingsService } from './tenant-settings.service';

@Module({
  imports: [DatabaseModule, AuthModule, TenancyModule, TenantAuthModule],
  controllers: [PlatformSettingsController, TenantSettingsController],
  providers: [PlatformSettingsService, TenantSettingsService],
  exports: [PlatformSettingsService, TenantSettingsService],
})
export class SettingsModule {}
