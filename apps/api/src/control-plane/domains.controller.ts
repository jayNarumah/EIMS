import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { CreateDomainRequestSchema, SetPrimaryDomainRequestSchema } from '@plentywise/contracts';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import type { PlatformActor } from '../auth/request-user';
import { SslIssuanceService } from '../domains/ssl-issuance.service';
import { DomainsService } from './domains.service';

@Controller('platform/tenants/:tenantId/domains')
@UseGuards(AuthGuard, PermissionsGuard)
export class DomainsController {
  constructor(
    private readonly domains: DomainsService,
    private readonly ssl: SslIssuanceService,
  ) {}

  @Get()
  @RequirePermission(PermissionKeys.PLATFORM_DOMAINS_MANAGE)
  list(@Param('tenantId') tenantId: string) {
    return this.domains.list(tenantId);
  }

  @Post()
  @RequirePermission(PermissionKeys.PLATFORM_DOMAINS_MANAGE)
  add(
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @CurrentUser() actor: PlatformActor,
  ) {
    const input = CreateDomainRequestSchema.parse(body);
    return this.domains.add(tenantId, actor.id, input);
  }

  @Post(':domainId/verify')
  @RequirePermission(PermissionKeys.PLATFORM_DOMAINS_MANAGE)
  verify(
    @Param('tenantId') tenantId: string,
    @Param('domainId') domainId: string,
    @CurrentUser() actor: PlatformActor,
  ) {
    return this.domains.verify(tenantId, actor.id, domainId);
  }

  @Post(':domainId/primary')
  @RequirePermission(PermissionKeys.PLATFORM_DOMAINS_MANAGE)
  setPrimary(
    @Param('tenantId') tenantId: string,
    @Param('domainId') domainId: string,
    @CurrentUser() actor: PlatformActor,
  ) {
    SetPrimaryDomainRequestSchema.parse({ domainId });
    return this.domains.setPrimary(tenantId, actor.id, domainId);
  }

  @Post(':domainId/ssl/issue')
  @RequirePermission(PermissionKeys.PLATFORM_DOMAINS_SSL)
  issueSsl(
    @Param('tenantId') tenantId: string,
    @Param('domainId') domainId: string,
    @CurrentUser() actor: PlatformActor,
  ) {
    return this.ssl.issue(tenantId, domainId, actor.id);
  }
}
