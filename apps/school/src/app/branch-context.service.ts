import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

export interface BranchSummary {
  id: string;
  code: string;
  name: string;
  status: string;
  city?: string | null;
  stateCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geofenceRadiusMeters?: number | null;
}

const BRANCH_KEY = 'pw.school.branchId';

@Injectable({ providedIn: 'root' })
export class BranchContextService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly branchesSignal = signal<BranchSummary[]>([]);
  private readonly branchIdSignal = signal<string | null>(sessionStorage.getItem(BRANCH_KEY));
  private readonly loadingSignal = signal(false);
  private readonly errorSignal = signal('');
  private loadPromise: Promise<void> | null = null;

  readonly branches = this.branchesSignal.asReadonly();
  readonly branchId = this.branchIdSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();
  readonly selected = computed(
    () => this.branchesSignal().find((branch) => branch.id === this.branchIdSignal()) ?? null,
  );
  readonly hasMultiple = computed(() => this.branchesSignal().length > 1);

  async ensureLoaded(): Promise<void> {
    if (this.branchesSignal().length) {
      this.syncSelection(this.branchesSignal());
      return;
    }
    if (this.loadPromise) {
      return this.loadPromise;
    }
    this.loadPromise = this.reload().finally(() => {
      this.loadPromise = null;
    });
    return this.loadPromise;
  }

  async reload(): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      this.branchesSignal.set([]);
      return;
    }
    this.loadingSignal.set(true);
    this.errorSignal.set('');
    try {
      const rows = await firstValueFrom(
        this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`),
      );
      this.branchesSignal.set(rows);
      this.syncSelection(rows);
    } catch (err: unknown) {
      this.errorSignal.set(
        (err as { error?: { message?: string }; message?: string })?.error?.message ??
          (err as { message?: string })?.message ??
          'Failed to load branches',
      );
    } finally {
      this.loadingSignal.set(false);
    }
  }

  setBranchId(branchId: string) {
    if (!branchId) {
      return;
    }
    const exists = this.branchesSignal().some((branch) => branch.id === branchId);
    if (!exists) {
      return;
    }
    this.branchIdSignal.set(branchId);
    sessionStorage.setItem(BRANCH_KEY, branchId);
  }

  private syncSelection(rows: BranchSummary[]) {
    if (!rows.length) {
      this.branchIdSignal.set(null);
      sessionStorage.removeItem(BRANCH_KEY);
      return;
    }
    const current = this.branchIdSignal();
    if (current && rows.some((branch) => branch.id === current)) {
      return;
    }
    const next = rows[0].id;
    this.branchIdSignal.set(next);
    sessionStorage.setItem(BRANCH_KEY, next);
  }
}
