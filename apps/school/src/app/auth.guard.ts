import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { InstitutionProfileService } from './institution-profile.service';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const institution = inject(InstitutionProfileService);
  const router = inject(Router);
  auth.bindBrowserTenantHost();
  if (auth.isAuthenticated()) {
    if (!institution.profile()) {
      await institution.refresh();
    }
    return true;
  }
  const ok = await auth.hydrate();
  if (ok) {
    return true;
  }
  return router.createUrlTree(['/login']);
};
