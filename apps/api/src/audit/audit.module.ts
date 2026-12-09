import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { PlatformAuditController } from './platform-audit.controller';
import { TenantAuditController } from './tenant-audit.controller';
import { TenantAuditService } from './tenant-audit.service';

@Module({
  imports: [TenancyModule, DatabaseModule, AuthModule, TenantAuthModule],
  controllers: [PlatformAuditController, TenantAuditController],
  providers: [TenantAuditService],
  exports: [TenantAuditService],
})
export class AuditModule {}
