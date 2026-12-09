import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const host = auth.tenantHost();
  const token = auth.token();
  let headers = req.headers;
  if (host && !headers.has('X-Plentywise-Tenant-Host')) {
    headers = headers.set('X-Plentywise-Tenant-Host', host);
  }
  if (token && !req.url.includes('/tenant/auth/login')) {
    headers = headers.set('Authorization', `Bearer ${token}`);
  }
  return next(req.clone({ headers }));
};
