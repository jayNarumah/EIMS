import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { SecurityModule } from '../security/security.module';
import { SettingsModule } from '../settings/settings.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { LearningService } from './learning.service';
import { TenantLearningController } from './tenant-learning.controller';

@Module({
  imports: [TenancyModule, EntitlementsModule, TenantAuthModule, AuditModule, SecurityModule, SettingsModule],
  controllers: [TenantLearningController],
  providers: [LearningService],
  exports: [LearningService],
})
export class LearningModule {}
