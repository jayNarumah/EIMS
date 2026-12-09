import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { SendCommunicationRequestSchema } from '@plentywise/contracts';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { CommunicationsService } from './communications.service';

@Controller('tenant/comms')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantCommunicationsController {
  constructor(private readonly communications: CommunicationsService) {}

  @Get('outbox')
  @RequirePermission(PermissionKeys.COMMS_SEND)
  list(@CurrentStaff() actor: StaffActor) {
    return this.communications.list(getRequestTenant()!.tenantId, actor.grants);
  }

  @Post('send')
  @RequirePermission(PermissionKeys.COMMS_SEND)
  send(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.communications.send(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      SendCommunicationRequestSchema.parse(body),
    );
  }
}
