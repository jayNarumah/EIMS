import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { EmisController } from './emis.controller';
import { EmisService } from './emis.service';

@Module({
  imports: [TenancyModule, TenantAuthModule, EntitlementsModule, AuditModule],
  controllers: [EmisController],
  providers: [EmisService],
  exports: [EmisService],
})
export class IntegrationsModule {}
