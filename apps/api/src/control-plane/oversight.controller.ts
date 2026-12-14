import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  BindOversightMemberRequestSchema,
  CreateOversightOrganisationRequestSchema,
} from '@plentywise/contracts';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequireAnyPermission, RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import type { PlatformActor } from '../auth/request-user';
import { OversightService } from './oversight.service';

@Controller('platform/oversight')
@UseGuards(AuthGuard, PermissionsGuard)
export class OversightController {
  constructor(private readonly oversight: OversightService) {}

  @Get('organisations')
  @RequirePermission(PermissionKeys.OVERSIGHT_REPORTS_VIEW)
  list(@Query('orgType') orgType?: 'government' | 'ngo') {
    return this.oversight.listOrganisations(orgType);
  }

  @Get('me/organisations')
  @RequirePermission(PermissionKeys.OVERSIGHT_REPORTS_VIEW)
  mine(@CurrentUser() actor: PlatformActor) {
    return this.oversight.myOrganisations(actor.id);
  }

  @Post('organisations')
  @RequireAnyPermission(
    PermissionKeys.OVERSIGHT_ORGS_CREATE,
    PermissionKeys.OVERSIGHT_ORGS_MANAGE,
  )
  create(@CurrentUser() actor: PlatformActor, @Body() body: unknown) {
    return this.oversight.createOrganisation(
      actor.id,
      actor.grants,
      CreateOversightOrganisationRequestSchema.parse(body),
    );
  }

  @Get('organisations/:organisationId/members')
  @RequirePermission(PermissionKeys.OVERSIGHT_ORGS_MANAGE)
  members(@CurrentUser() actor: PlatformActor, @Param('organisationId') organisationId: string) {
    return this.oversight.listMembers(organisationId, actor.grants);
  }

  @Post('members')
  @RequirePermission(PermissionKeys.OVERSIGHT_ORGS_MANAGE)
  bind(@CurrentUser() actor: PlatformActor, @Body() body: unknown) {
    return this.oversight.bindMember(
      actor.id,
      actor.grants,
      BindOversightMemberRequestSchema.parse(body),
    );
  }
}
