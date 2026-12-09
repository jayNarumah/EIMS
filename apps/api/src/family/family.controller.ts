import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { GrantFamilyAccessRequestSchema, LoginRequestSchema } from '@plentywise/contracts';
import type { Request } from 'express';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { FamilyAuthGuard, getFamilyActor } from './family-auth.guard';
import { FamilyAuthService } from './family-auth.service';
import { FamilyService } from './family.service';

@Controller()
export class FamilyController {
  constructor(
    private readonly familyAuth: FamilyAuthService,
    private readonly family: FamilyService,
  ) {}

  @Post('family/auth/login')
  login(@Req() req: Request, @Body() body: unknown) {
    const tenant = getRequestTenant()!;
    const input = LoginRequestSchema.parse(body);
    return this.familyAuth.login(tenant.tenantId, input.email, input.password, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('family/auth/logout')
  @UseGuards(FamilyAuthGuard)
  async logout(@Req() req: Request) {
    const tenant = getRequestTenant()!;
    const header = req.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : null;
    await this.familyAuth.logout(tenant.tenantId, token);
    return { ok: true };
  }

  @Get('family/auth/me')
  @UseGuards(FamilyAuthGuard)
  me(@Req() req: Request & Record<string, unknown>) {
    return this.familyAuth.me(getFamilyActor(req));
  }

  @Get('family/children')
  @UseGuards(FamilyAuthGuard)
  children(@Req() req: Request & Record<string, unknown>) {
    const actor = getFamilyActor(req);
    return this.family.listChildren(getRequestTenant()!.tenantId, actor.id);
  }

  @Post('tenant/family/access')
  @UseGuards(StaffAuthGuard, StaffPermissionsGuard)
  @RequirePermission(PermissionKeys.FAMILY_ACCESS_GRANT)
  grant(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = GrantFamilyAccessRequestSchema.parse(body);
    return this.family.grantAccess(getRequestTenant()!.tenantId, actor.id, actor.grants, input);
  }
}
