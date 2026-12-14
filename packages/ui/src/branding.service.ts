import { Injectable, signal } from '@angular/core';
import {
  applyTenantBranding,
  DEFAULT_TENANT_BRANDING,
  normalizeTenantBranding,
  readCachedTenantBranding,
  type TenantBranding,
} from './tenant-branding';

@Injectable({ providedIn: 'root' })
export class BrandingService {
  private readonly brandingSignal = signal<TenantBranding>(
    readCachedTenantBranding() ?? DEFAULT_TENANT_BRANDING,
  );

  readonly branding = this.brandingSignal.asReadonly();

  constructor() {
    const cached = readCachedTenantBranding();
    if (cached) {
      this.apply(cached);
    }
  }

  apply(input: Partial<TenantBranding> | TenantBranding): TenantBranding {
    const next = applyTenantBranding(input);
    this.brandingSignal.set(next);
    return next;
  }

  reset() {
    this.apply(DEFAULT_TENANT_BRANDING);
  }

  fromApiPayload(payload: unknown, host = ''): TenantBranding {
    return normalizeTenantBranding(payload as Partial<TenantBranding>, host);
  }
}
