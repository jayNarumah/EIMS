import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { LoginRequestSchema } from '@plentywise/contracts';
import type { Request } from 'express';
import { AuthGuard } from './auth.guard';
import { CurrentUser } from './current-user.decorator';
import { PlatformAuthService } from './platform-auth.service';
import type { PlatformActor } from './request-user';

@Controller('platform/auth')
export class AuthController {
  constructor(private readonly auth: PlatformAuthService) {}

  @Post('login')
  async login(@Body() body: unknown, @Req() req: Request) {
    const input = LoginRequestSchema.parse(body);
    return this.auth.login(input.email, input.password, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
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
