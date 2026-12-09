import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { FamilyAuthService, type FamilyActor } from './family-auth.service';

export const FAMILY_ACTOR_KEY = 'plentywiseFamilyActor';

@Injectable()
export class FamilyAuthGuard implements CanActivate {
  constructor(private readonly auth: FamilyAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const tenant = getRequestTenant();
    if (!tenant) {
      throw new UnauthorizedException('Tenant context required');
    }
    const req = context.switchToHttp().getRequest<Request & Record<string, unknown>>();
    const header = req.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : null;
    const actor = await this.auth.resolveActor(tenant.tenantId, token);
    req[FAMILY_ACTOR_KEY] = actor;
    return true;
  }
}

export function getFamilyActor(req: Request & Record<string, unknown>): FamilyActor {
  const actor = req[FAMILY_ACTOR_KEY] as FamilyActor | undefined;
  if (!actor) {
    throw new UnauthorizedException('Authentication required');
  }
  return actor;
}
