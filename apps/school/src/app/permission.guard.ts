import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const permissionGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const permission = route.data['permission'] as string | undefined;
  const permissions = (route.data['permissions'] as string[] | undefined) ?? [];

  const allowed = permission
    ? auth.hasPermission(permission)
    : permissions.length
      ? permissions.some((key) => auth.hasPermission(key))
      : true;

  if (allowed) {
    return true;
  }
  return router.createUrlTree(['/']);
};
