import { SetMetadata } from '@nestjs/common';
import type { PermissionRequirement, ScopeType } from '@plentywise/authz';
import { requirePermission } from '@plentywise/authz';

export const PERMISSIONS_KEY = 'plentywise:permissions';

export const RequirePermissions = (...requirements: PermissionRequirement[]) =>
  SetMetadata(PERMISSIONS_KEY, requirements);

export const RequirePermission = (
  permission: string,
  scopeType: ScopeType = 'institution',
  scopeId: string | null = null,
) => RequirePermissions(requirePermission(permission, scopeType, scopeId));
