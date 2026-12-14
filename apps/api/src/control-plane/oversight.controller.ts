import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  BindOversightMemberRequestSchema,
  CreateOversightOfficerRequestSchema,
  CreateOversightOrganisationRequestSchema,
  UpdateOversightOrganisationRequestSchema,
} from '@plentywise/contracts';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequireAnyPermission, RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import type { PlatformActor } from '../auth/request-user';
import { OversightService } from './oversight.service';

const OfficerStatusSchema = z.object({
  status: z.enum(['active', 'disabled']),
});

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

  @Patch('organisations/:organisationId')
  @RequireAnyPermission(
    PermissionKeys.OVERSIGHT_ORGS_CREATE,
    PermissionKeys.OVERSIGHT_ORGS_MANAGE,
  )
  update(
    @CurrentUser() actor: PlatformActor,
    @Param('organisationId') organisationId: string,
    @Body() body: unknown,
  ) {
    return this.oversight.updateOrganisation(
      actor.id,
      actor.grants,
      organisationId,
      UpdateOversightOrganisationRequestSchema.parse(body),
    );
  }

  @Get('organisations/:organisationId/members')
  @RequireAnyPermission(
    PermissionKeys.OVERSIGHT_ORGS_CREATE,
    PermissionKeys.OVERSIGHT_ORGS_MANAGE,
  )
  members(@CurrentUser() actor: PlatformActor, @Param('organisationId') organisationId: string) {
    return this.oversight.listMembers(organisationId, actor.id, actor.grants);
  }

  @Post('organisations/:organisationId/officers')
  @RequireAnyPermission(
    PermissionKeys.OVERSIGHT_ORGS_CREATE,
    PermissionKeys.OVERSIGHT_ORGS_MANAGE,
  )
  createOfficer(
    @CurrentUser() actor: PlatformActor,
    @Param('organisationId') organisationId: string,
    @Body() body: unknown,
  ) {
    return this.oversight.createOfficer(
      actor.id,
      actor.grants,
      organisationId,
      CreateOversightOfficerRequestSchema.parse(body),
    );
  }

  @Patch('organisations/:organisationId/officers/:platformUserId')
  @RequireAnyPermission(
    PermissionKeys.OVERSIGHT_ORGS_CREATE,
    PermissionKeys.OVERSIGHT_ORGS_MANAGE,
  )
  setOfficerStatus(
    @CurrentUser() actor: PlatformActor,
    @Param('organisationId') organisationId: string,
    @Param('platformUserId') platformUserId: string,
    @Body() body: unknown,
  ) {
    const { status } = OfficerStatusSchema.parse(body);
    return this.oversight.setOfficerStatus(
      actor.id,
      actor.grants,
      organisationId,
      platformUserId,
      status,
    );
  }

  @Post('members')
  @RequireAnyPermission(
    PermissionKeys.OVERSIGHT_ORGS_CREATE,
    PermissionKeys.OVERSIGHT_ORGS_MANAGE,
  )
  bind(@CurrentUser() actor: PlatformActor, @Body() body: unknown) {
    return this.oversight.bindMember(
      actor.id,
      actor.grants,
      BindOversightMemberRequestSchema.parse(body),
    );
  }
}
