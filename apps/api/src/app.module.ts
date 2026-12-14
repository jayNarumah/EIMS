import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import path from 'node:path';
import { AuthModule } from './auth/auth.module';
import { ZodExceptionFilter } from './common/zod-exception.filter';
import { ControlPlaneModule } from './control-plane/control-plane.module';
import { PlatformOpsModule } from './control-plane/platform-ops.module';
import { DatabaseModule } from './database/database.module';
import { EntitlementsModule } from './entitlements/entitlements.module';
import { HealthModule } from './health/health.module';
import { RedisModule } from './redis/redis.module';
import { MetricsModule } from './observability/metrics.module';
import { AcademicsModule } from './academics/academics.module';
import { AuditModule } from './audit/audit.module';
import { CommunicationsModule } from './communications/communications.module';
import { FamilyModule } from './family/family.module';
import { HrModule } from './hr/hr.module';
import { LearningModule } from './learning/learning.module';
import { OfflineModule } from './offline/offline.module';
import { OrganizationModule } from './organization/organization.module';
import { PaymentsModule } from './payments/payments.module';
import { ReportingModule } from './reporting/reporting.module';
import { SecurityModule } from './security/security.module';
import { SettingsModule } from './settings/settings.module';
import { StudentsModule } from './students/students.module';
import { TenancyModule } from './tenancy/tenancy.module';
import { TenantHostMiddleware } from './tenancy/tenant-host.middleware';
import { TenantAuthModule } from './tenant-auth/tenant-auth.module';
import { SeedModule } from './seed/seed.module';
import { DocumentsModule } from './documents/documents.module';
import { StorageModule } from './storage/storage.module';
import { IntegrationsModule } from './integrations/integrations.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), '../../.env'),
      ],
    }),
    StorageModule,
    DatabaseModule,
    RedisModule,
    HealthModule,
    AuthModule,
    TenantAuthModule,
    ControlPlaneModule,
    PlatformOpsModule,
    EntitlementsModule,
    OrganizationModule,
    AcademicsModule,
    StudentsModule,
    HrModule,
    FamilyModule,
    LearningModule,
    CommunicationsModule,
    OfflineModule,
    PaymentsModule,
    ReportingModule,
    SecurityModule,
    SettingsModule,
    DocumentsModule,
    TenancyModule,
    AuditModule,
    MetricsModule,
    SeedModule,
    IntegrationsModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: ZodExceptionFilter }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantHostMiddleware).forRoutes('*');
  }
}
