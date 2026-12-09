import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { LoginRequestSchema, MfaVerifyRequestSchema } from '@plentywise/contracts';
import { z } from 'zod';
import type { Request } from 'express';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from './current-staff.decorator';
import { StaffAuthGuard, getStaffActor } from './staff-auth.guard';
import { StaffAuthService, type StaffActor } from './staff-auth.service';

@Controller('tenant/auth')
export class TenantAuthController {
  constructor(private readonly auth: StaffAuthService) {}

  @Post('login')
  async login(@Body() body: unknown, @Req() req: Request) {
    const tenant = getRequestTenant();
    if (!tenant) {
      throw new Error('Tenant context missing');
    }
    await this.auth.ensureBootstrapAdmin(tenant.tenantId, tenant.slug);
    const input = LoginRequestSchema.parse(body);
    return this.auth.login(tenant.tenantId, input.email, input.password, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('mfa/verify')
  async verifyMfa(@Body() body: unknown) {
    const tenant = getRequestTenant()!;
    const input = MfaVerifyRequestSchema.parse(body);
    return this.auth.verifyMfa(tenant.tenantId, input.mfaToken, input.code);
  }

  @Post('mfa/enroll')
  @UseGuards(StaffAuthGuard)
  enroll(@CurrentStaff() actor: StaffActor) {
    return this.auth.enrollMfa(getRequestTenant()!.tenantId, actor.id);
  }

  @Post('mfa/confirm')
  @UseGuards(StaffAuthGuard)
  confirm(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(body);
    return this.auth.confirmMfa(getRequestTenant()!.tenantId, actor.id, input.code);
  }

  @Post('mfa/disable')
  @UseGuards(StaffAuthGuard)
  disable(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(body);
    return this.auth.disableMfa(getRequestTenant()!.tenantId, actor.id, input.code);
  }

  @Post('logout')
  @UseGuards(StaffAuthGuard)
  async logout(@Req() req: Request) {
    const tenant = getRequestTenant()!;
    const header = req.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : null;
    await this.auth.logout(tenant.tenantId, token);
    return { ok: true };
  }

  @Get('me')
  @UseGuards(StaffAuthGuard)
  async me(@Req() req: Request & Record<string, unknown>) {
    return this.auth.me(getStaffActor(req));
  }
}
