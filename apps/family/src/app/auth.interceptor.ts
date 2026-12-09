import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const headers = auth.tenantHeaders();
  let nextReq = req;
  const host = headers.get('X-Plentywise-Tenant-Host');
  const token = headers.get('Authorization');
  if (host) {
    nextReq = nextReq.clone({ setHeaders: { 'X-Plentywise-Tenant-Host': host } });
  }
  if (token && !req.headers.has('Authorization')) {
    nextReq = nextReq.clone({ setHeaders: { Authorization: token } });
  }
  return next(nextReq);
};
