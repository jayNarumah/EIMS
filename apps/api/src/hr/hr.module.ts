import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { HrService } from './hr.service';
import { TenantHrController } from './tenant-hr.controller';

@Module({
  imports: [TenancyModule, EntitlementsModule, TenantAuthModule, AuditModule],
  controllers: [TenantHrController],
  providers: [HrService],
  exports: [HrService],
})
export class HrModule {}
