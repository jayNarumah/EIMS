import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import {
  ConfirmService,
  IconComponent,
  LocationsMapComponent,
  NIGERIA_STATES,
  PageHeaderComponent,
  SkeletonComponent,
  nigeriaLgaSelectOptions,
  type LocationMapPin,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface TenantSummary {
  id: string;
  slug: string;
  displayName: string;
  status: string;
  primaryHostname: string | null;
  planCode: string | null;
  schoolType?: string;
  schemaVersion: string | null;
  createdAt: string;
}

interface SchoolMapLocation {
  tenantId: string;
  slug: string;
  displayName: string;
  schoolType?: string | null;
  status: string;
  city?: string | null;
  latitude: number;
  longitude: number;
  detail?: string;
}

const SCHOOL_TYPE_OPTIONS = [
  { value: 'government', label: 'Government' },
  { value: 'private', label: 'Private' },
  { value: 'faith_based', label: 'Faith-based' },
  { value: 'community', label: 'Community' },
  { value: 'other', label: 'Other' },
] as const;

type LifecycleAction = 'suspend' | 'restore' | 'archive';

@Component({
  selector: 'pw-tenants-page',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    PageHeaderComponent,
    IconComponent,
    RouterLink,
    SkeletonComponent,
    LocationsMapComponent,
  ],
  template: `
    <div class="pw-page">
    @if (provisionOpen()) {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Schools', action: 'list' },
          { label: 'Onboard' }
        ]"
        title="Onboard school"
        subtitle="Collect institution details and the first administrator login, then provision an isolated database."
        (crumbAction)="closeProvision()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeProvision()">Cancel</button>
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }
      @if (provisionNotice()) {
        <p class="pw-banner" role="status">{{ provisionNotice() }}</p>
      }

      <section class="pw-form-panel" aria-label="School onboarding form">
        <form class="pw-form" [formGroup]="form" (ngSubmit)="create()">
          <fieldset class="pw-form-section">
            <legend>Institution</legend>
            <div class="pw-form-grid">
              <label class="pw-field">
                <span>School name</span>
                <input formControlName="displayName" autocomplete="organization" placeholder="Model Primary School Gusau" />
              </label>
              <label class="pw-field">
                <span>Slug</span>
                <input formControlName="slug" autocomplete="off" spellcheck="false" placeholder="gusau-model" />
                @if (form.controls.slug.dirty && form.controls.slug.hasError('pattern')) {
                  <span class="pw-field-error">Use lowercase letters, numbers, and hyphens.</span>
                }
                <span class="pw-field-hint">Portal URL will be {{ subdomainFor(form.controls.slug.value) }}</span>
              </label>
              <label class="pw-field">
                <span>School type</span>
                <select formControlName="schoolType">
                  @for (option of schoolTypeOptions; track option.value) {
                    <option [value]="option.value">{{ option.label }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Plan</span>
                <select formControlName="planCode">
                  <option value="starter">Starter</option>
                  <option value="professional">Professional</option>
                  <option value="enterprise">Enterprise</option>
                  <option value="pay_once">Pay once</option>
                </select>
              </label>
              <label class="pw-field">
                <span>State</span>
                <select formControlName="stateCode" (change)="onProvisionStateChange()">
                  <option value="">Select state</option>
                  @for (state of nigeriaStates; track state.code) {
                    <option [value]="state.code">{{ state.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Local government</span>
                <select
                  formControlName="jurisdictionCode"
                  [disabled]="!form.controls.stateCode.value"
                >
                  <option value="">
                    {{ form.controls.stateCode.value ? 'Select LGA' : 'Select state first' }}
                  </option>
                  @for (lga of provisionLgaOptions(); track lga.code) {
                    <option [value]="lga.code">{{ lga.name }}</option>
                  }
                </select>
                <span class="pw-field-hint">Optional LGEA scope for maps and oversight</span>
              </label>
              <label class="pw-field">
                <span>City / town</span>
                <input formControlName="city" autocomplete="address-level2" placeholder="Gusau" />
              </label>
              <label class="pw-field pw-span-2">
                <span>Address</span>
                <input formControlName="addressLine" autocomplete="street-address" placeholder="Adjacent Emir Palace Road" />
              </label>
            </div>
          </fieldset>

          <fieldset class="pw-form-section">
            <legend>School contact</legend>
            <div class="pw-form-grid">
              <label class="pw-field">
                <span>Contact email</span>
                <input formControlName="contactEmail" type="email" autocomplete="email" placeholder="info@school.gov.ng" />
              </label>
              <label class="pw-field">
                <span>Contact phone</span>
                <input formControlName="contactPhone" type="tel" autocomplete="tel" placeholder="+234…" />
              </label>
            </div>
          </fieldset>

          <fieldset class="pw-form-section">
            <legend>Administrator login</legend>
            <p class="pw-hint">This account signs in to the school portal as school super admin.</p>
            <div class="pw-form-grid">
              <label class="pw-field">
                <span>Admin full name</span>
                <input formControlName="adminDisplayName" autocomplete="name" placeholder="Fatima Abdullahi" />
              </label>
              <label class="pw-field">
                <span>Admin email</span>
                <input formControlName="adminEmail" type="email" autocomplete="username" placeholder="admin@school.local" />
              </label>
              <label class="pw-field">
                <span>Temporary password</span>
                <input formControlName="adminPassword" type="text" autocomplete="new-password" placeholder="Min. 8 characters" />
              </label>
              <label class="pw-field">
                <span>Confirm password</span>
                <input formControlName="adminPasswordConfirm" type="text" autocomplete="new-password" />
                @if (form.hasError('passwordMismatch') && form.controls.adminPasswordConfirm.dirty) {
                  <span class="pw-field-error">Passwords do not match.</span>
                }
              </label>
            </div>
          </fieldset>

          <div class="pw-form-actions">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeProvision()">Cancel</button>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="form.invalid || creating()">
              {{ creating() ? 'Provisioning…' : 'Provision school' }}
            </button>
          </div>
        </form>
      </section>
    } @else {
    <section class="pw-portal-hero" aria-label="Welcome">
      <div class="pw-portal-hero-copy">
        <p class="pw-portal-hero-kicker">Platform · Schools</p>
        <h1>Schools</h1>
        <p>Provision an isolated database and manage activation lifecycle for each institution.</p>
      </div>
      <div class="pw-portal-hero-meta">
        @if (!loading() && tenants().length) {
          <span class="pw-portal-chip">{{ tenants().length }} schools</span>
          <span class="pw-portal-chip">{{ countByStatus('active') }} active</span>
          <span class="pw-portal-chip">{{ mapPins().length }} mapped</span>
        } @else {
          <span class="pw-portal-chip">School directory</span>
        }
      </div>
    </section>

    <pw-page-header
      [crumbs]="[{ label: 'Home', link: '/' }, { label: 'Schools' }]"
      title="Directory"
      subtitle="Search, filter and provision schools."
    >
      @if (auth.hasPermission('platform.tenants.create')) {
        <button type="button" class="pw-button pw-button-primary" (click)="openProvision()">
          + Onboard school
        </button>
      }
    </pw-page-header>

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    @if (!loading() && tenants().length) {
      <section class="pw-kpi-grid" aria-label="Schools summary">
        <article class="pw-kpi" data-tone="green">
          <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="building" /></span>
          <div class="pw-kpi-copy">
            <span>Total schools</span>
            <strong>{{ tenants().length }}</strong>
            <em>{{ mapPins().length }} on the map</em>
          </div>
        </article>
        <article class="pw-kpi" data-tone="mint">
          <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="heart" /></span>
          <div class="pw-kpi-copy">
            <span>Active</span>
            <strong>{{ countByStatus('active') }}</strong>
            <em>Serving traffic</em>
          </div>
        </article>
        <article class="pw-kpi" data-tone="amber">
          <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="lock" /></span>
          <div class="pw-kpi-copy">
            <span>Suspended</span>
            <strong>{{ countByStatus('suspended') }}</strong>
            <em>{{ countByStatus('archived') }} archived</em>
          </div>
        </article>
        <article class="pw-kpi" data-tone="sky">
          <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="search" /></span>
          <div class="pw-kpi-copy">
            <span>Matching filters</span>
            <strong>{{ visible().length }}</strong>
            <em>Current search result</em>
          </div>
        </article>
      </section>
    }

    <section class="pw-panel" [attr.aria-busy]="loading()">
      <header class="pw-panel-head">
        <div>
          <h2>Schools map</h2>
          <p>{{ mapPins().length }} located</p>
        </div>
      </header>
      @if (loading()) {
        <pw-skeleton preset="list" [rows]="3" />
      } @else {
        <pw-locations-map
          [pins]="mapPins()"
          badgeTitle="Schools"
          ariaLabel="Map of provisioned schools"
          [height]="360"
          [zoom]="9"
        />
      }
    </section>

    <div class="pw-filters">
      <label class="pw-search pw-toolbar-grow">
        <pw-icon name="search" />
        <input
          type="search"
          placeholder="Search schools by name, slug, or hostname..."
          [value]="query()"
          (input)="onQuery($event)"
          aria-label="Search schools"
        />
      </label>
      <select class="pw-filter" [value]="statusFilter()" (change)="statusFilter.set($any($event.target).value)" aria-label="Filter by status">
        <option value="all">All Status</option>
        @for (status of statusOptions(); track status) {
          <option [value]="status">{{ statusLabel(status) }}</option>
        }
      </select>
      <select class="pw-filter" [value]="typeFilter()" (change)="typeFilter.set($any($event.target).value)" aria-label="Filter by type">
        <option value="all">All Types</option>
        @for (option of schoolTypeOptions; track option.value) {
          <option [value]="option.value">{{ option.label }}</option>
        }
      </select>
      <select class="pw-filter" [value]="planFilter()" (change)="planFilter.set($any($event.target).value)" aria-label="Filter by plan">
        <option value="all">All Plans</option>
        @for (plan of planOptions(); track plan) {
          <option [value]="plan">{{ planLabel(plan) }}</option>
        }
      </select>
    </div>

    <section class="pw-panel" [attr.aria-busy]="loading()">
      <header class="pw-panel-head">
        <div>
          <h2>School directory</h2>
          <p>{{ visible().length }} of {{ tenants().length }} schools</p>
        </div>
      </header>
      @if (loading()) {
        <pw-skeleton preset="list" [rows]="5" />
      } @else if (error() && !tenants().length) {
        <div class="pw-empty">
          <span class="pw-glyph"><pw-icon name="building" /></span>
          <strong>Directory unavailable</strong>
          <p>The school list could not be loaded.</p>
          <button type="button" class="pw-button pw-button-secondary" (click)="reload()">Try again</button>
        </div>
      } @else {
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead>
              <tr>
                <th>School</th>
                <th>Hostname</th>
                <th>Type</th>
                <th>Plan</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (tenant of visible(); track tenant.id) {
                <tr [attr.title]="rowTitle(tenant)">
                  <td>
                    <div class="pw-cell-stack">
                      <strong><a class="school-link" [routerLink]="['/schools', tenant.id]">{{ tenant.displayName }}</a></strong>
                      <span>{{ tenant.slug }}</span>
                    </div>
                  </td>
                  <td>{{ tenant.primaryHostname || '—' }}</td>
                  <td>{{ schoolTypeLabel(tenant.schoolType) }}</td>
                  <td>{{ planLabel(tenant.planCode) || '—' }}</td>
                  <td><span class="pw-pill" [attr.data-tone]="tone(tenant.status)">{{ statusLabel(tenant.status) }}</span></td>
                  <td>
                    <div class="pw-cell-actions">
                      @if (auth.hasPermission('platform.tenants.lifecycle')) {
                        @for (action of actionsFor(tenant.status); track action) {
                          <button
                            type="button"
                            class="pw-button pw-button-secondary row-action"
                            [disabled]="busyId() === tenant.id"
                            (click)="lifecycle(tenant, action)"
                          >
                            {{ labelFor(action) }}
                          </button>
                        }
                      }
                      <a class="pw-button pw-button-secondary row-action" [routerLink]="['/schools', tenant.id]">Open</a>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="pw-table-empty">
                    {{ tenants().length ? 'No schools match these filters.' : 'No schools yet. Provision a school to give it its own database and subdomain.' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="pw-pagination">
          <span>Showing {{ visible().length }} of {{ tenants().length }} {{ tenants().length === 1 ? 'school' : 'schools' }}</span>
        </div>
      }
    </section>
    }
    </div>
  `,
  styles: [
    `
      .row-action {
        height: 30px;
        margin-top: 0;
        padding: 0 10px;
        font-size: 12px;
      }
      .school-link {
        color: inherit;
        text-decoration: none;
      }
      .school-link:hover {
        color: var(--pw-accent-deep);
      }
    `,
  ],
})
export class TenantsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);

  readonly tenants = signal<TenantSummary[]>([]);
  readonly mapLocations = signal<SchoolMapLocation[]>([]);
  readonly loading = signal(true);
  readonly creating = signal(false);
  readonly busyId = signal<string | null>(null);
  readonly error = signal('');
  readonly query = signal('');
  readonly statusFilter = signal('all');
  readonly typeFilter = signal('all');
  readonly planFilter = signal('all');
  readonly provisionOpen = signal(false);
  readonly provisionNotice = signal('');

  readonly mapPins = computed((): LocationMapPin[] =>
    this.mapLocations().map((row) => ({
      id: row.tenantId,
      label: row.displayName,
      latitude: row.latitude,
      longitude: row.longitude,
      detail:
        row.detail ||
        [this.schoolTypeLabel(row.schoolType), row.city, row.status].filter(Boolean).join(' · '),
    })),
  );

  readonly statusOptions = computed(() =>
    Array.from(new Set(this.tenants().map((tenant) => tenant.status).filter(Boolean))).sort(),
  );

  readonly planOptions = computed(() =>
    Array.from(
      new Set(this.tenants().map((tenant) => tenant.planCode).filter((code): code is string => !!code)),
    ).sort(),
  );

  readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    const status = this.statusFilter();
    const type = this.typeFilter();
    const plan = this.planFilter();
    return this.tenants().filter((tenant) => {
      if (status !== 'all' && tenant.status !== status) {
        return false;
      }
      if (type !== 'all' && (tenant.schoolType || 'government') !== type) {
        return false;
      }
      if (plan !== 'all' && tenant.planCode !== plan) {
        return false;
      }
      if (!q) {
        return true;
      }
      return [
        tenant.displayName,
        tenant.slug,
        tenant.primaryHostname,
        tenant.status,
        tenant.planCode,
        tenant.schoolType,
        this.schoolTypeLabel(tenant.schoolType),
      ]
        .filter((value) => !!value)
        .some((value) => String(value).toLowerCase().includes(q));
    });
  });

  readonly schoolTypeOptions = SCHOOL_TYPE_OPTIONS;
  readonly nigeriaStates = NIGERIA_STATES;

  readonly form = this.fb.nonNullable.group(
    {
      slug: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
      displayName: ['', Validators.required],
      planCode: ['starter', Validators.required],
      schoolType: ['government', Validators.required],
      stateCode: [''],
      jurisdictionCode: [''],
      city: [''],
      addressLine: [''],
      contactEmail: ['', [Validators.email]],
      contactPhone: [''],
      adminDisplayName: ['', [Validators.required, Validators.minLength(2)]],
      adminEmail: ['', [Validators.required, Validators.email]],
      adminPassword: ['', [Validators.required, Validators.minLength(8)]],
      adminPasswordConfirm: ['', [Validators.required, Validators.minLength(8)]],
    },
    {
      validators: (group) => {
        const password = group.get('adminPassword')?.value;
        const confirm = group.get('adminPasswordConfirm')?.value;
        return password && confirm && password !== confirm ? { passwordMismatch: true } : null;
      },
    },
  );

  ngOnInit() {
    this.reload();
  }

  subdomainFor(slug: string) {
    const value = slug.trim().toLowerCase() || 'slug';
    const base =
      (globalThis as { PW_TENANT_BASE_DOMAIN?: string }).PW_TENANT_BASE_DOMAIN?.trim() || 'localhost';
    return `${value}.${base.replace(/^\.+/, '').replace(/\.+$/, '')}`;
  }

  provisionLgaOptions() {
    return nigeriaLgaSelectOptions(this.form.controls.stateCode.value);
  }

  onProvisionStateChange() {
    this.form.controls.jurisdictionCode.setValue('');
  }

  countByStatus(status: string) {
    return this.tenants().filter((tenant) => tenant.status === status).length;
  }

  openProvision() {
    this.error.set('');
    this.provisionNotice.set('');
    this.form.reset({
      planCode: 'starter',
      schoolType: 'government',
      stateCode: '',
      jurisdictionCode: '',
      city: '',
      addressLine: '',
      contactEmail: '',
      contactPhone: '',
      adminDisplayName: '',
      adminEmail: '',
      adminPassword: '',
      adminPasswordConfirm: '',
    });
    this.provisionOpen.set(true);
  }

  closeProvision() {
    this.provisionOpen.set(false);
    this.creating.set(false);
  }

  onQuery(event: Event) {
    this.query.set((event.target as HTMLInputElement).value);
  }

  initials(name: string) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) {
      return '•';
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  tone(status: string) {
    switch (status) {
      case 'active':
        return 'positive';
      case 'failed':
      case 'suspended':
      case 'archived':
        return 'danger';
      case 'requested':
      case 'provisioning':
      case 'validating':
        return 'warning';
      default:
        return 'neutral';
    }
  }

  statusLabel(status: string) {
    if (!status) {
      return 'Unknown';
    }
    return status.charAt(0).toUpperCase() + status.slice(1);
  }

  planLabel(code: string | null) {
    switch (code) {
      case 'starter':
        return 'Starter';
      case 'professional':
        return 'Professional';
      case 'enterprise':
        return 'Enterprise';
      case 'pay_once':
        return 'Pay once';
      default:
        return code ?? '';
    }
  }

  schoolTypeLabel(code?: string | null) {
    const match = SCHOOL_TYPE_OPTIONS.find((option) => option.value === code);
    return match?.label ?? (code ? code : 'Government');
  }

  rowTitle(tenant: TenantSummary) {
    const plan = this.planLabel(tenant.planCode);
    const type = this.schoolTypeLabel(tenant.schoolType);
    const schema = tenant.schemaVersion ? `Schema ${tenant.schemaVersion}` : 'Schema pending';
    const detail = plan ? `${type} · ${plan} · ${schema}` : `${type} · ${schema}`;
    return `${tenant.displayName} · ${detail}`;
  }

  actionsFor(status: string): LifecycleAction[] {
    if (status === 'active') {
      return ['suspend'];
    }
    if (status === 'suspended') {
      return ['restore', 'archive'];
    }
    if (status === 'failed') {
      return ['archive'];
    }
    return [];
  }

  labelFor(action: LifecycleAction) {
    switch (action) {
      case 'suspend':
        return 'Suspend';
      case 'restore':
        return 'Restore';
      case 'archive':
        return 'Archive';
    }
  }

  reload() {
    this.loading.set(true);
    this.http.get<TenantSummary[]>(`${API_BASE}/platform/tenants`).subscribe({
      next: (rows) => {
        this.tenants.set(rows);
        this.loading.set(false);
        this.error.set('');
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message ?? err?.message ?? 'Failed to load schools');
      },
    });
    this.http.get<SchoolMapLocation[]>(`${API_BASE}/platform/tenants/map-locations`).subscribe({
      next: (rows) => this.mapLocations.set(rows),
      error: () => this.mapLocations.set([]),
    });
  }

  create() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const payload = {
      slug: raw.slug.trim().toLowerCase(),
      displayName: raw.displayName.trim(),
      planCode: raw.planCode,
      schoolType: raw.schoolType,
      ...(raw.jurisdictionCode.trim()
        ? { jurisdictionCode: raw.jurisdictionCode.trim().toUpperCase() }
        : raw.stateCode.trim()
          ? { jurisdictionCode: raw.stateCode.trim().toUpperCase() }
          : {}),
      ...(raw.city.trim() ? { city: raw.city.trim() } : {}),
      ...(raw.addressLine.trim() ? { addressLine: raw.addressLine.trim() } : {}),
      ...(raw.contactEmail.trim() ? { contactEmail: raw.contactEmail.trim() } : {}),
      ...(raw.contactPhone.trim() ? { contactPhone: raw.contactPhone.trim() } : {}),
      adminEmail: raw.adminEmail.trim().toLowerCase(),
      adminDisplayName: raw.adminDisplayName.trim(),
      adminPassword: raw.adminPassword,
    };
    this.creating.set(true);
    this.error.set('');
    this.http.post<TenantSummary>(`${API_BASE}/platform/tenants`, payload).subscribe({
      next: (tenant) => {
        this.creating.set(false);
        this.provisionOpen.set(false);
        this.provisionNotice.set(
          `${tenant.displayName} is ready. Admin ${payload.adminEmail} can sign in at http://${tenant.primaryHostname || this.subdomainFor(tenant.slug)}:4301`,
        );
        this.reload();
      },
      error: (err) => {
        this.creating.set(false);
        this.error.set(err?.error?.message ?? err?.message ?? 'Provisioning failed');
      },
    });
  }

  async lifecycle(tenant: TenantSummary, action: LifecycleAction) {
    const labels: Record<LifecycleAction, { title: string; message: string; confirmLabel: string; tone: 'default' | 'warning' | 'danger' }> = {
      suspend: {
        title: `Suspend ${tenant.displayName}?`,
        message: 'Staff and family portals for this school will be blocked until restored.',
        confirmLabel: 'Suspend school',
        tone: 'warning',
      },
      restore: {
        title: `Restore ${tenant.displayName}?`,
        message: 'The school returns to active operation on its dedicated database.',
        confirmLabel: 'Restore school',
        tone: 'default',
      },
      archive: {
        title: `Archive ${tenant.displayName}?`,
        message: 'Archiving is a strong lifecycle step. The school stays isolated and should not be used for day-to-day work.',
        confirmLabel: 'Archive school',
        tone: 'danger',
      },
    };
    const copy = labels[action];
    const ok = await this.confirm.ask({
      title: copy.title,
      message: copy.message,
      confirmLabel: copy.confirmLabel,
      tone: copy.tone,
    });
    if (!ok) {
      return;
    }
    this.busyId.set(tenant.id);
    this.http
      .post<TenantSummary>(`${API_BASE}/platform/tenants/${tenant.id}/lifecycle`, {
        action,
        reason: `${action} via landlord UI`,
      })
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.reload();
        },
        error: (err) => {
          this.busyId.set(null);
          this.error.set(err?.error?.message ?? err?.message ?? `Failed to ${action} school`);
        },
      });
  }
}
