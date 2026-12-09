import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { StaffAuthService, type StaffActor } from './staff-auth.service';

export const STAFF_ACTOR_KEY = 'plentywiseStaffActor';

@Injectable()
export class StaffAuthGuard implements CanActivate {
  constructor(private readonly auth: StaffAuthService) {}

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
    req[STAFF_ACTOR_KEY] = actor;
    return true;
  }
}

export function getStaffActor(req: Request & Record<string, unknown>): StaffActor {
  const actor = req[STAFF_ACTOR_KEY] as StaffActor | undefined;
  if (!actor) {
    throw new UnauthorizedException('Authentication required');
  }
  return actor;
}
