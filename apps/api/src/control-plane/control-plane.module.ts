import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationModule } from '../organization/organization.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { DomainsController } from './domains.controller';
import { DomainsService } from './domains.service';
import { LandlordRegistryService } from './landlord-registry.service';
import { SslIssuanceService } from '../domains/ssl-issuance.service';
import { ImpersonationService } from './impersonation.service';
import { OversightController } from './oversight.controller';
import { OversightService } from './oversight.service';
import { ProvisioningService } from './provisioning.service';
import { TenantLifecycleService } from './tenant-lifecycle.service';
import { TenantsController } from './tenants.controller';
import { WorkerJobsController } from './worker-jobs.controller';

@Module({
  imports: [
    DatabaseModule,
    OrganizationModule,
    forwardRef(() => TenancyModule),
    forwardRef(() => AuthModule),
    forwardRef(() => TenantAuthModule),
  ],
  controllers: [TenantsController, DomainsController, WorkerJobsController, OversightController],
  providers: [
    LandlordRegistryService,
    ProvisioningService,
    TenantLifecycleService,
    DomainsService,
    OversightService,
    ImpersonationService,
    SslIssuanceService,
  ],
  exports: [LandlordRegistryService, ProvisioningService, DatabaseModule, OversightService],
})
export class ControlPlaneModule {}
