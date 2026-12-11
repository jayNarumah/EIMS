import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { TenancyModule } from '../tenancy/tenancy.module';
import { StaffAuthGuard } from './staff-auth.guard';
import { StaffAuthService } from './staff-auth.service';
import { StaffPasskeyService } from './staff-passkey.service';
import { StaffPermissionsGuard } from './staff-permissions.guard';
import { TenantAuthController } from './tenant-auth.controller';

@Module({
  imports: [TenancyModule],
  controllers: [TenantAuthController],
  providers: [
    StaffAuthService,
    StaffPasskeyService,
    StaffAuthGuard,
    StaffPermissionsGuard,
    RateLimitService,
  ],
  exports: [StaffAuthService, StaffAuthGuard, StaffPermissionsGuard],
})
export class TenantAuthModule {}
