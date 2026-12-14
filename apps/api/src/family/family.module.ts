import { Module, forwardRef } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { LearningModule } from '../learning/learning.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { FamilyAuthGuard } from './family-auth.guard';
import { FamilyAuthService } from './family-auth.service';
import { FamilyController } from './family.controller';
import { FamilyService } from './family.service';

@Module({
  imports: [
    TenancyModule,
    EntitlementsModule,
    TenantAuthModule,
    AuditModule,
    forwardRef(() => LearningModule),
  ],
  controllers: [FamilyController],
  providers: [FamilyAuthService, FamilyService, FamilyAuthGuard],
  exports: [FamilyAuthService, FamilyService, FamilyAuthGuard],
})
export class FamilyModule {}
