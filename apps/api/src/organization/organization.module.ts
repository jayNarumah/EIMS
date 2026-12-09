import { Module } from '@nestjs/common';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { BranchService } from './branch.service';
import { TenantBranchesController } from './tenant-branches.controller';

@Module({
  imports: [TenancyModule, EntitlementsModule, TenantAuthModule],
  controllers: [TenantBranchesController],
  providers: [BranchService],
  exports: [BranchService],
})
export class OrganizationModule {}
