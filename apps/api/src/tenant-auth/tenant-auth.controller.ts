import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  LoginRequestSchema,
  MfaVerifyRequestSchema,
  PasskeyLoginOptionsRequestSchema,
  PasskeyLoginVerifyRequestSchema,
  PasskeyRegisterVerifyRequestSchema,
} from '@plentywise/contracts';
import { z } from 'zod';
import type { Request } from 'express';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from './current-staff.decorator';
import { StaffAuthGuard, getStaffActor } from './staff-auth.guard';
import { StaffAuthService, type StaffActor } from './staff-auth.service';
import { StaffPasskeyService } from './staff-passkey.service';

@Controller('tenant/auth')
export class TenantAuthController {
  constructor(
    private readonly auth: StaffAuthService,
    private readonly passkeys: StaffPasskeyService,
  ) {}

  @Post('login')
  async login(@Body() body: unknown, @Req() req: Request) {
    const tenant = getRequestTenant();
    if (!tenant) {
      throw new Error('Tenant context missing');
    }
    // SEC-B02: never bootstrap admin credentials on the public login path.
    const input = LoginRequestSchema.parse(body);
    return this.auth.login(tenant.tenantId, input.email, input.password, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('passkey/register/options')
  @UseGuards(StaffAuthGuard)
  beginPasskeyRegister(@CurrentStaff() actor: StaffActor) {
    return this.passkeys.beginRegistration(getRequestTenant()!.tenantId, actor);
  }

  @Post('passkey/register/verify')
  @UseGuards(StaffAuthGuard)
  finishPasskeyRegister(
    @CurrentStaff() actor: StaffActor,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const input = PasskeyRegisterVerifyRequestSchema.parse(body);
    return this.passkeys.finishRegistration(
      getRequestTenant()!.tenantId,
      actor,
      input.response,
      input.nickname,
      typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
    );
  }

  @Post('passkey/login/options')
  beginPasskeyLogin(@Body() body: unknown, @Req() req: Request) {
    const tenant = getRequestTenant()!;
    const input = PasskeyLoginOptionsRequestSchema.parse(body ?? {});
    return this.passkeys.beginAuthentication(tenant.tenantId, input.email, req.ip);
  }

  @Post('passkey/login/verify')
  finishPasskeyLogin(@Body() body: unknown, @Req() req: Request) {
    const tenant = getRequestTenant()!;
    const input = PasskeyLoginVerifyRequestSchema.parse(body);
    return this.passkeys.finishAuthentication(tenant.tenantId, input.response, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      origin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
    });
  }

  @Get('passkey/credentials')
  @UseGuards(StaffAuthGuard)
  listPasskeys(@CurrentStaff() actor: StaffActor) {
    return this.passkeys.list(getRequestTenant()!.tenantId, actor);
  }

  @Delete('passkey/credentials/:id')
  @UseGuards(StaffAuthGuard)
  removePasskey(@CurrentStaff() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.passkeys.remove(getRequestTenant()!.tenantId, actor, id);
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
