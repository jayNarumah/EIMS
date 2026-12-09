import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { MailAdapter } from '../mail/mail.adapter';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { CommunicationsService } from './communications.service';
import { TenantCommunicationsController } from './tenant-communications.controller';

@Module({
  imports: [TenancyModule, EntitlementsModule, TenantAuthModule, AuditModule],
  controllers: [TenantCommunicationsController],
  providers: [CommunicationsService, MailAdapter],
  exports: [CommunicationsService],
})
export class CommunicationsModule {}
