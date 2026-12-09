import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { grantAllows, type PermissionRequirement } from '@plentywise/authz';
import type { Request } from 'express';
import { PERMISSIONS_KEY } from './permissions.decorator';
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

    const req = context.switchToHttp().getRequest<Request & Record<string, unknown>>();
    const actor = req[PLATFORM_ACTOR_KEY] as PlatformActor | undefined;
    if (!actor) {
      throw new ForbiddenException('Missing authenticated actor');
    }

    const allowed = requirements.every((requirement) =>
      grantAllows(
        actor.grants,
        requirement.permission,
        requirement.scopeType ?? 'institution',
        requirement.scopeId ?? null,
      ),
    );
    if (!allowed) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return true;
  }
}
