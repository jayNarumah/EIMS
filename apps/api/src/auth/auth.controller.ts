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
import { AuthGuard } from './auth.guard';
import { CurrentUser } from './current-user.decorator';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformPasskeyService } from './platform-passkey.service';
import type { PlatformActor } from './request-user';

@Controller('platform/auth')
export class AuthController {
  constructor(
    private readonly auth: PlatformAuthService,
    private readonly passkeys: PlatformPasskeyService,
  ) {}

  @Post('login')
  async login(@Body() body: unknown, @Req() req: Request) {
    const input = LoginRequestSchema.parse(body);
    return this.auth.login(input.email, input.password, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('passkey/register/options')
  @UseGuards(AuthGuard)
  beginPasskeyRegister(@CurrentUser() actor: PlatformActor) {
    return this.passkeys.beginRegistration(actor);
  }

  @Post('passkey/register/verify')
  @UseGuards(AuthGuard)
  finishPasskeyRegister(
    @CurrentUser() actor: PlatformActor,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const input = PasskeyRegisterVerifyRequestSchema.parse(body);
    return this.passkeys.finishRegistration(
      actor,
      input.response,
      input.nickname,
      typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
    );
  }

  @Post('passkey/login/options')
  beginPasskeyLogin(@Body() body: unknown) {
    const input = PasskeyLoginOptionsRequestSchema.parse(body ?? {});
    return this.passkeys.beginAuthentication(input.email);
  }

  @Post('passkey/login/verify')
  finishPasskeyLogin(@Body() body: unknown, @Req() req: Request) {
    const input = PasskeyLoginVerifyRequestSchema.parse(body);
    return this.passkeys.finishAuthentication(input.response, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      origin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
    });
  }

  @Get('passkey/credentials')
  @UseGuards(AuthGuard)
  listPasskeys(@CurrentUser() actor: PlatformActor) {
    return this.passkeys.list(actor);
  }

  @Delete('passkey/credentials/:id')
  @UseGuards(AuthGuard)
  removePasskey(@CurrentUser() actor: PlatformActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.passkeys.remove(actor, id);
  }

  @Post('mfa/verify')
  async verifyMfa(@Body() body: unknown) {
    const input = MfaVerifyRequestSchema.parse(body);
    return this.auth.verifyMfa(input.mfaToken, input.code);
  }

  @Post('mfa/enroll')
  @UseGuards(AuthGuard)
  enrollMfa(@CurrentUser() actor: PlatformActor) {
    return this.auth.enrollMfa(actor.id);
  }

  @Post('mfa/confirm')
  @UseGuards(AuthGuard)
  confirmMfa(@CurrentUser() actor: PlatformActor, @Body() body: unknown) {
    const input = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(body);
    return this.auth.confirmMfa(actor.id, input.code);
  }

  @Post('mfa/disable')
  @UseGuards(AuthGuard)
  disableMfa(@CurrentUser() actor: PlatformActor, @Body() body: unknown) {
    const input = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(body);
    return this.auth.disableMfa(actor.id, input.code);
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  async logout(@Req() req: Request) {
    const header = req.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : null;
    await this.auth.logout(token);
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@CurrentUser() actor: PlatformActor) {
    return this.auth.me(actor);
  }
}
