import { Controller, Get, NotFoundException } from '@nestjs/common';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { OperationsService } from './operations.service';

@Controller('public/website')
export class PublicWebsiteController {
  constructor(private readonly operations: OperationsService) {}

  @Get()
  list() {
    const tenant = getRequestTenant();
    if (!tenant) {
      throw new NotFoundException('Tenant host required');
    }
    return this.operations.listPublishedWebsite(tenant.tenantId);
  }
}
