import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { SettingsModule } from '../settings/settings.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { InternalReportingJobsController } from './internal-reporting-jobs.controller';
import { OperationsService } from './operations.service';
import { PlatformReportingController } from './platform-reporting.controller';
import { ReportingService } from './reporting.service';
import { PublicWebsiteController } from './public-website.controller';
import { TenantOperationsController } from './tenant-operations.controller';
import { TenantReportingController } from './tenant-reporting.controller';

@Module({
  imports: [
    DatabaseModule,
    TenancyModule,
    EntitlementsModule,
    TenantAuthModule,
    AuditModule,
    AuthModule,
    SettingsModule,
  ],
  controllers: [
    TenantReportingController,
    TenantOperationsController,
    PublicWebsiteController,
    PlatformReportingController,
    InternalReportingJobsController,
  ],
  providers: [ReportingService, OperationsService],
  exports: [ReportingService, OperationsService],
})
export class ReportingModule {}

