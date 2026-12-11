import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { AcademicService } from './academic.service';
import { TenantAcademicsController } from './tenant-academics.controller';

@Module({
  imports: [TenancyModule, EntitlementsModule, TenantAuthModule, AuditModule],
  controllers: [TenantAcademicsController],
  providers: [AcademicService],
  exports: [AcademicService],
})
export class AcademicsModule {}
