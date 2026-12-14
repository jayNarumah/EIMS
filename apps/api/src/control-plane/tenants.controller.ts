import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  CreateTenantRequestSchema,
  ImpersonateTenantRequestSchema,
  TenantLifecycleRequestSchema,
  UpdateTenantSchoolTypeRequestSchema,
} from '@plentywise/contracts';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import type { PlatformActor } from '../auth/request-user';
import { BranchService } from '../organization/branch.service';
import { ImpersonationService } from './impersonation.service';
import { LandlordRegistryService } from './landlord-registry.service';
import { ProvisioningService } from './provisioning.service';
import { TenantLifecycleService } from './tenant-lifecycle.service';
import { PolicyPackService } from '../entitlements/policy-pack.service';

/** City fallbacks when a tenant has no geofence yet (Zamfara + common demo cities). */
const CITY_COORDS: Record<string, { latitude: number; longitude: number }> = {
  gusau: { latitude: 12.1704, longitude: 6.6641 },
  'kaura namoda': { latitude: 12.5904, longitude: 6.5792 },
  'talata mafara': { latitude: 12.568, longitude: 6.062 },
  anka: { latitude: 12.108, longitude: 5.767 },
  bakura: { latitude: 12.426, longitude: 5.873 },
  bungudu: { latitude: 12.269, longitude: 6.563 },
  gummi: { latitude: 12.145, longitude: 5.228 },
  maru: { latitude: 11.604, longitude: 6.404 },
  tsafe: { latitude: 11.942, longitude: 6.921 },
  zurmi: { latitude: 12.777, longitude: 6.784 },
  shinkafi: { latitude: 13.073, longitude: 6.506 },
  maradun: { latitude: 12.55, longitude: 6.24 },
  abuja: { latitude: 9.0765, longitude: 7.3986 },
  kaduna: { latitude: 10.51, longitude: 7.417 },
};

@Controller('platform/tenants')
@UseGuards(AuthGuard, PermissionsGuard)
export class TenantsController {
  constructor(
    private readonly provisioning: ProvisioningService,
    private readonly registry: LandlordRegistryService,
    private readonly lifecycle: TenantLifecycleService,
    private readonly impersonation: ImpersonationService,
    private readonly branches: BranchService,
    private readonly policyPacks: PolicyPackService,
  ) {}

  @Get()
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_VIEW)
  async list() {
    return this.registry.listTenants();
  }

  @Get('map-locations')
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_VIEW)
  async mapLocations() {
    const tenants = await this.registry.listTenants();
    const locations: Array<{
      tenantId: string;
      slug: string;
      displayName: string;
      schoolType: string | null;
      status: string;
      branchId: string | null;
      branchName: string | null;
      city: string | null;
      latitude: number;
      longitude: number;
      detail: string;
    }> = [];

    for (const tenant of tenants) {
      if (tenant.status === 'archived' || tenant.status === 'failed') {
        continue;
      }
      try {
        const branches = await this.branches.list(tenant.id);
        const withGeo = branches.find(
          (branch) => branch.latitude != null && branch.longitude != null,
        );
        if (withGeo?.latitude != null && withGeo.longitude != null) {
          locations.push({
            tenantId: tenant.id,
            slug: tenant.slug,
            displayName: tenant.displayName,
            schoolType: tenant.schoolType ?? null,
            status: tenant.status,
            branchId: withGeo.id,
            branchName: withGeo.name,
            city: withGeo.city,
            latitude: withGeo.latitude,
            longitude: withGeo.longitude,
            detail: `${withGeo.name}${withGeo.city ? ` · ${withGeo.city}` : ''}`,
          });
          continue;
        }
        const cityBranch = branches.find((branch) => branch.city);
        const cityKey = cityBranch?.city?.trim().toLowerCase() ?? '';
        const fallback = CITY_COORDS[cityKey];
        if (fallback) {
          locations.push({
            tenantId: tenant.id,
            slug: tenant.slug,
            displayName: tenant.displayName,
            schoolType: tenant.schoolType ?? null,
            status: tenant.status,
            branchId: cityBranch?.id ?? null,
            branchName: cityBranch?.name ?? null,
            city: cityBranch?.city ?? null,
            latitude: fallback.latitude,
            longitude: fallback.longitude,
            detail: cityBranch?.city
              ? `${cityBranch.name} · ${cityBranch.city}`
              : 'City estimate',
          });
        }
      } catch {
        // Skip tenants whose operational DB is not ready.
      }
    }

    return locations;
  }

  @Get(':id')
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_VIEW)
  async get(@Param('id') id: string) {
    const tenant = await this.registry.getTenant(id);
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    return tenant;
  }

  @Post()
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_CREATE)
  async create(@Body() body: unknown) {
    const input = CreateTenantRequestSchema.parse(body);
    return this.provisioning.createTenant(input);
  }

  @Put(':id/school-type')
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_LIFECYCLE)
  async updateSchoolType(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @CurrentUser() actor: PlatformActor,
  ) {
    const input = UpdateTenantSchoolTypeRequestSchema.parse(body);
    const existing = await this.registry.getTenant(id);
    if (!existing) {
      throw new NotFoundException('Tenant not found');
    }
    const updated = await this.registry.updateSchoolType(id, input.schoolType);
    await this.policyPacks.applyToTenant(id, input.schoolType, actor.id);
    return updated;
  }

  @Post(':id/lifecycle')
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_LIFECYCLE)
  async lifecycleAction(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: PlatformActor,
  ) {
    const input = TenantLifecycleRequestSchema.parse(body);
    return this.lifecycle.transition(id, input.action, actor.id, input.reason);
  }

  @Post(':id/provisioning/retry')
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_CREATE)
  async retryProvisioning(@Param('id') id: string) {
    return this.provisioning.retryTenant(id);
  }

  @Post(':id/impersonate')
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_IMPERSONATE)
  async impersonate(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: PlatformActor,
  ) {
    return this.impersonation.start(
      id,
      actor.id,
      actor.grants,
      ImpersonateTenantRequestSchema.parse(body),
    );
  }
}
