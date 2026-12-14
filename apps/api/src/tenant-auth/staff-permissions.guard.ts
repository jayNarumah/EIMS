import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { grantAllows, hasPermissionGrant, type PermissionRequirement } from '@plentywise/authz';
import type { Request } from 'express';
import {
  PERMISSIONS_KEY,
  PERMISSIONS_MODE_KEY,
  type PermissionsMode,
} from '../auth/permissions.decorator';
import { STAFF_ACTOR_KEY } from './staff-auth.guard';
import type { StaffActor } from './staff-auth.service';

@Injectable()
export class StaffPermissionsGuard implements CanActivate {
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
    const actor = req[STAFF_ACTOR_KEY] as StaffActor | undefined;
    if (!actor) {
      throw new UnauthorizedException('Authentication required');
    }
    // Coarse gate: permission present on any valid grant. Branch/section isolation
    // is enforced in services with grantAllows / resolveAccessibleScopeIds (INV-04).
    const matches = (requirement: PermissionRequirement) => {
      if (requirement.scopeId != null) {
        return grantAllows(
          actor.grants,
          requirement.permission,
          requirement.scopeType ?? 'institution',
          requirement.scopeId,
        );
      }
      return hasPermissionGrant(actor.grants, requirement.permission);
    };
    const allowed = mode === 'any' ? requirements.some(matches) : requirements.every(matches);
    if (!allowed) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return true;
  }
}
