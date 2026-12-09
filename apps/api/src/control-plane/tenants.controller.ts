import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  CreateTenantRequestSchema,
  TenantLifecycleRequestSchema,
} from '@plentywise/contracts';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import type { PlatformActor } from '../auth/request-user';
import { LandlordRegistryService } from './landlord-registry.service';
import { ProvisioningService } from './provisioning.service';
import { TenantLifecycleService } from './tenant-lifecycle.service';

@Controller('platform/tenants')
@UseGuards(AuthGuard, PermissionsGuard)
export class TenantsController {
  constructor(
    private readonly provisioning: ProvisioningService,
    private readonly registry: LandlordRegistryService,
    private readonly lifecycle: TenantLifecycleService,
  ) {}

  @Get()
  @RequirePermission(PermissionKeys.PLATFORM_TENANTS_VIEW)
  async list() {
    return this.registry.listTenants();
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
}
