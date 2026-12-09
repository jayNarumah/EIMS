import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module';
import { StaffAuthGuard } from './staff-auth.guard';
import { StaffAuthService } from './staff-auth.service';
import { StaffPermissionsGuard } from './staff-permissions.guard';
import { TenantAuthController } from './tenant-auth.controller';

@Module({
  imports: [TenancyModule],
  controllers: [TenantAuthController],
  providers: [StaffAuthService, StaffAuthGuard, StaffPermissionsGuard],
  exports: [StaffAuthService, StaffAuthGuard, StaffPermissionsGuard],
})
export class TenantAuthModule {}
