import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { grantAllows, type PermissionRequirement } from '@plentywise/authz';
import type { Request } from 'express';
import {
  PERMISSIONS_KEY,
  PERMISSIONS_MODE_KEY,
  type PermissionsMode,
} from './permissions.decorator';
import { PLATFORM_ACTOR_KEY, type PlatformActor } from './request-user';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requirements =
      this.reflector.getAllAndOverride<PermissionRequirement[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    if (!requirements.length) {
      return true;
    }
    const mode =
      this.reflector.getAllAndOverride<PermissionsMode>(PERMISSIONS_MODE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'all';

    const req = context.switchToHttp().getRequest<Request & Record<string, unknown>>();
    const actor = req[PLATFORM_ACTOR_KEY] as PlatformActor | undefined;
    if (!actor) {
      throw new ForbiddenException('Missing authenticated actor');
    }

    const matches = (requirement: PermissionRequirement) =>
      grantAllows(
        actor.grants,
        requirement.permission,
        requirement.scopeType ?? 'institution',
        requirement.scopeId ?? null,
      );
    const allowed = mode === 'any' ? requirements.some(matches) : requirements.every(matches);
    if (!allowed) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return true;
  }
}
