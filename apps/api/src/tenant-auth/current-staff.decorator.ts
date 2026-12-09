import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { STAFF_ACTOR_KEY } from './staff-auth.guard';
import type { StaffActor } from './staff-auth.service';

export const CurrentStaff = createParamDecorator((_data: unknown, ctx: ExecutionContext): StaffActor => {
  const req = ctx.switchToHttp().getRequest<Request & Record<string, unknown>>();
  const actor = req[STAFF_ACTOR_KEY] as StaffActor | undefined;
  if (!actor) {
    throw new UnauthorizedException('Authentication required');
  }
  return actor;
});
