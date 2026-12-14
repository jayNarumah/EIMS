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
import { PlatformFamilyController } from './platform-family.controller';
import { PlatformFamilyService } from './platform-family.service';
import { OversightController } from './oversight.controller';
import { OversightService } from './oversight.service';
import { PlatformBrandingController, PlatformBrandingAuthController } from './platform-branding.controller';
import { PlatformBrandingService } from './platform-branding.service';
import { ProvisioningService } from './provisioning.service';
import { TenantLifecycleService } from './tenant-lifecycle.service';
import { TenantsController } from './tenants.controller';
import { WorkerJobsController } from './worker-jobs.controller';
import { ImpersonationExchangeController } from './impersonation-exchange.controller';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { MailAdapter } from '../mail/mail.adapter';

@Module({
  imports: [
    DatabaseModule,
    OrganizationModule,
    forwardRef(() => TenancyModule),
    forwardRef(() => AuthModule),
    forwardRef(() => TenantAuthModule),
    forwardRef(() => EntitlementsModule),
  ],
  controllers: [
    TenantsController,
    DomainsController,
    WorkerJobsController,
    OversightController,
    PlatformFamilyController,
    PlatformBrandingController,
    PlatformBrandingAuthController,
    ImpersonationExchangeController,
  ],
  providers: [
    LandlordRegistryService,
    ProvisioningService,
    TenantLifecycleService,
    DomainsService,
    OversightService,
    PlatformBrandingService,
    PlatformFamilyService,
    ImpersonationService,
    SslIssuanceService,
    MailAdapter,
  ],
  exports: [LandlordRegistryService, ProvisioningService, DatabaseModule, OversightService],
})
export class ControlPlaneModule {}
