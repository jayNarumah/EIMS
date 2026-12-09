import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { PlatformAuthService } from './platform-auth.service';
import { PLATFORM_ACTOR_KEY } from './request-user';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: PlatformAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & Record<string, unknown>>();
    const header = req.headers.authorization;
    const token = typeof header === 'string' && header.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : null;
    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }
    const actor = await this.auth.resolveActor(token);
    req[PLATFORM_ACTOR_KEY] = actor;
    return true;
  }
}
