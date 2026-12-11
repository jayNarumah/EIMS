import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Route data: `permission` string or `permissions` any-of list, plus optional `oversightSurface`. */
export const permissionGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const permission = route.data['permission'] as string | undefined;
  const permissions = route.data['permissions'] as string[] | undefined;
  const oversightSurface = route.data['oversightSurface'] as 'government' | 'ngo' | undefined;

  const allowed =
    (permission ? auth.hasPermission(permission) : true) &&
    (permissions?.length ? permissions.some((key) => auth.hasPermission(key)) : true) &&
    (oversightSurface ? auth.hasOversightSurface(oversightSurface) : true);

  if (allowed) {
    return true;
  }
  return router.createUrlTree([auth.homePath()]);
};
