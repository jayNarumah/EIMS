import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api-base';

export interface InstitutionProfile {
  tenantId?: string;
  planCode?: string;
  schoolType?: string;
  packLabel?: string;
  modules: Record<string, boolean>;
  features: Record<string, boolean | number | string>;
}

const FEATURE = {
  islamiyyah: 'modules.islamiyyah.enabled',
  hostel: 'modules.ops.hostel.enabled',
  clinic: 'modules.ops.clinic.enabled',
  library: 'modules.ops.library.enabled',
  procurement: 'modules.ops.procurement.enabled',
  website: 'modules.ops.website.enabled',
  payroll: 'modules.payroll.enabled',
  accounting: 'modules.accounting.enabled',
  expenses: 'modules.expenses.enabled',
  lms: 'modules.lms.enabled',
  virtualClass: 'modules.lms.virtual_class.enabled',
  cbt: 'modules.cbt.enabled',
  tvet: 'academics.tvet.enabled',
} as const;

function isOn(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

@Injectable({ providedIn: 'root' })
export class InstitutionProfileService {
  private readonly http = inject(HttpClient);
  private readonly profileSignal = signal<InstitutionProfile | null>(null);

  readonly profile = this.profileSignal.asReadonly();
  readonly schoolType = computed(() => this.profileSignal()?.schoolType ?? 'government');
  readonly packLabel = computed(() => this.profileSignal()?.packLabel ?? 'School');

  async refresh(): Promise<void> {
    try {
      const row = await firstValueFrom(
        this.http.get<InstitutionProfile>(`${API_BASE}/tenant/security/profile`),
      );
      this.profileSignal.set({
        ...row,
        modules: row.modules ?? {},
        features: row.features ?? {},
      });
    } catch {
      this.profileSignal.set(null);
    }
  }

  clear() {
    this.profileSignal.set(null);
  }

  hasModule(moduleKey: string): boolean {
    return Boolean(this.profileSignal()?.modules[moduleKey]);
  }

  hasFeature(featureKey: string): boolean {
    return isOn(this.profileSignal()?.features?.[featureKey]);
  }

  readonly islamiyyah = computed(() => this.hasFeature(FEATURE.islamiyyah));
  readonly hostel = computed(() => this.hasFeature(FEATURE.hostel));
  readonly clinic = computed(() => this.hasFeature(FEATURE.clinic));
  readonly library = computed(() => this.hasFeature(FEATURE.library));
  readonly procurement = computed(() => this.hasFeature(FEATURE.procurement));
  readonly website = computed(() => this.hasFeature(FEATURE.website));
  readonly payroll = computed(() => this.hasFeature(FEATURE.payroll));
  readonly accounting = computed(() => this.hasFeature(FEATURE.accounting));
  readonly expenses = computed(() => this.hasFeature(FEATURE.expenses));
  readonly lms = computed(() => this.hasFeature(FEATURE.lms));
  readonly virtualClass = computed(() => this.hasFeature(FEATURE.virtualClass));
  readonly cbt = computed(() => this.hasFeature(FEATURE.cbt));
  readonly tvet = computed(() => this.hasFeature(FEATURE.tvet));
  readonly campusOps = computed(
    () =>
      this.hostel() ||
      this.clinic() ||
      this.library() ||
      this.procurement() ||
      this.website(),
  );
  readonly financeOps = computed(() => this.payroll() || this.accounting() || this.expenses());
}
