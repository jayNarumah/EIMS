import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { SecurityModule } from '../security/security.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { FamilyModule } from '../family/family.module';
import { PaymentsService } from './payments.service';
import { PaystackClient } from './paystack.client';
import { TenantPaymentsController } from './tenant-payments.controller';
import { FamilyPaymentsController } from './family-payments.controller';

@Module({
  imports: [
    TenancyModule,
    EntitlementsModule,
    TenantAuthModule,
    AuditModule,
    SecurityModule,
    FamilyModule,
  ],
  controllers: [TenantPaymentsController, FamilyPaymentsController],
  providers: [PaymentsService, PaystackClient],
  exports: [PaymentsService, PaystackClient],
})
export class PaymentsModule {}
