import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { ReportingModule } from '../reporting/reporting.module';
import { SecurityModule } from '../security/security.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { FamilyModule } from '../family/family.module';
import { PaymentsService } from './payments.service';
import { PaystackClient } from './paystack.client';
import { PaystackWebhookController } from './paystack-webhook.controller';
import { PaystackWebhookService } from './paystack-webhook.service';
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
    ReportingModule,
  ],
  controllers: [TenantPaymentsController, FamilyPaymentsController, PaystackWebhookController],
  providers: [PaymentsService, PaystackClient, PaystackWebhookService],
  exports: [PaymentsService, PaystackClient],
})
export class PaymentsModule {}
