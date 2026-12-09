import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { PLATFORM_ACTOR_KEY, type PlatformActor } from './request-user';

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): PlatformActor => {
  const req = ctx.switchToHttp().getRequest<Request & Record<string, unknown>>();
  const actor = req[PLATFORM_ACTOR_KEY] as PlatformActor | undefined;
  if (!actor) {
    throw new UnauthorizedException('Authentication required');
  }
  return actor;
});
