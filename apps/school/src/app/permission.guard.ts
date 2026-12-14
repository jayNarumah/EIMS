import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { InstitutionProfileService } from './institution-profile.service';

export const permissionGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const institution = inject(InstitutionProfileService);
  const router = inject(Router);
  const permission = route.data['permission'] as string | undefined;
  const permissions = (route.data['permissions'] as string[] | undefined) ?? [];
  const modules = (route.data['modules'] as string[] | undefined) ?? [];
  const features = (route.data['features'] as string[] | undefined) ?? [];

  const allowed = permission
    ? auth.hasPermission(permission)
    : permissions.length
      ? permissions.some((key) => auth.hasPermission(key))
      : true;
  const moduleOk = !modules.length || modules.some((key) => institution.hasModule(key));
  const featureOk = !features.length || features.some((key) => institution.hasFeature(key));

  if (allowed && moduleOk && featureOk) {
    return true;
  }
  return router.createUrlTree(['/']);
};
