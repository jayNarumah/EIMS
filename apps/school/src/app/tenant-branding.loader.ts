import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { BrandingService, type TenantBranding } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class TenantBrandingLoader {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly branding = inject(BrandingService);

  async loadForHost(host: string): Promise<TenantBranding | null> {
    const trimmed = host.trim().toLowerCase();
    if (!trimmed) {
      return null;
    }
    try {
      const payload = await firstValueFrom(
        this.http.get<Partial<TenantBranding>>(`${API_BASE}/tenant/branding`, {
          headers: { 'X-Plentywise-Tenant-Host': trimmed },
        }),
      );
      return this.branding.apply({ ...payload, host: trimmed });
    } catch {
      return null;
    }
  }

  async refreshFromSession(): Promise<TenantBranding | null> {
    const host = this.auth.tenantHost()?.trim();
    if (!host) {
      return null;
    }
    return this.loadForHost(host);
  }
}
