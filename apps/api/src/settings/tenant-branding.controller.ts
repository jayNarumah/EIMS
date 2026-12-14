import { Controller, Get, NotFoundException } from '@nestjs/common';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { TenantBrandingService } from './tenant-branding.service';

/** Public branding for school/family boot, login, and chrome (INV-15 surface). */
@Controller('tenant/branding')
export class TenantBrandingController {
  constructor(private readonly branding: TenantBrandingService) {}

  @Get()
  get() {
    const tenant = getRequestTenant();
    if (!tenant) {
      throw new NotFoundException('Tenant host required');
    }
    return this.branding.getPublicBranding(
      tenant.tenantId,
      tenant.primaryHostname || '',
      tenant.slug,
    );
  }
}
