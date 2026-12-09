import { Module } from '@nestjs/common';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { DomainGatesService } from './domain-gates.service';
import { SecurityGatesController } from './security-gates.controller';

@Module({
  imports: [TenancyModule, EntitlementsModule, TenantAuthModule],
  controllers: [SecurityGatesController],
  providers: [DomainGatesService],
  exports: [DomainGatesService],
})
export class SecurityModule {}
