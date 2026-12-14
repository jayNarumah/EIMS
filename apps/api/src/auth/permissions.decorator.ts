import { applyDecorators, SetMetadata } from '@nestjs/common';
import type { PermissionRequirement, ScopeType } from '@plentywise/authz';
import { requirePermission } from '@plentywise/authz';

export const PERMISSIONS_KEY = 'plentywise:permissions';
export const PERMISSIONS_MODE_KEY = 'plentywise:permissions-mode';

export type PermissionsMode = 'all' | 'any';

export const RequirePermissions = (...requirements: PermissionRequirement[]) =>
  SetMetadata(PERMISSIONS_KEY, requirements);

export const RequirePermission = (
  permission: string,
  scopeType: ScopeType = 'institution',
  scopeId: string | null = null,
) => RequirePermissions(requirePermission(permission, scopeType, scopeId));

/** Allow access when the actor has at least one of the listed permissions. */
export const RequireAnyPermission = (...permissions: string[]) =>
  applyDecorators(
    SetMetadata(PERMISSIONS_MODE_KEY, 'any' satisfies PermissionsMode),
    RequirePermissions(...permissions.map((permission) => requirePermission(permission))),
  );