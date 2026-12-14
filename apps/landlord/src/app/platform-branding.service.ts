import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_BASE } from './api-base';

export interface PlatformPublicBranding {
  workspaceLabel: string;
  tagline: string;
  mapTitle: string;
  jurisdictionCode: string | null;
  agencies: Array<{ agency: string; email: string }>;
}

@Injectable({ providedIn: 'root' })
export class PlatformBrandingService {
  private readonly http = inject(HttpClient);
  readonly branding = signal<PlatformPublicBranding | null>(null);

  load() {
    if (this.branding()) {
      return;
    }
    this.http.get<PlatformPublicBranding>(`${API_BASE}/platform/public/branding`).subscribe({
      next: (row) => this.branding.set(row),
      error: () =>
        this.branding.set({
          workspaceLabel: 'Education',
          tagline:
            'Jurisdiction reporting for ministry, basic-education board and local education authority desks.',
          mapTitle: 'Jurisdiction',
          jurisdictionCode: null,
          agencies: [],
        }),
    });
  }
}
