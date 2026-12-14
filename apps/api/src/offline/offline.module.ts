import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { ReportingModule } from '../reporting/reporting.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { OfflineSyncService } from './offline-sync.service';
import { TenantOfflineController } from './tenant-offline.controller';

@Module({
  imports: [TenancyModule, EntitlementsModule, TenantAuthModule, AuditModule, ReportingModule],
  controllers: [TenantOfflineController],
  providers: [OfflineSyncService],
  exports: [OfflineSyncService],
})
export class OfflineModule {}
