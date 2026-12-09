import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { StudentsService } from './students.service';
import { TenantStudentsController } from './tenant-students.controller';

@Module({
  imports: [TenancyModule, EntitlementsModule, TenantAuthModule, AuditModule],
  controllers: [TenantStudentsController],
  providers: [StudentsService],
  exports: [StudentsService],
})
export class StudentsModule {}
