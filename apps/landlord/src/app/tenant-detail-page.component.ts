import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  ConfirmService,
  IconComponent,
  LocationsMapComponent,
  PageHeaderComponent,
  SkeletonComponent,
  coordsForCity,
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
}

const SCHOOL_TYPE_OPTIONS = [
  {
    value: 'government',
    label: 'Government',
    hint: 'Enrolment, attendance, exams and statutory fees. Boarding and public site stay off until enabled.',
  },
  {
    value: 'private',
    label: 'Private',
    hint: 'Full campus operations, fees and learning. Islamiyyah stays optional.',
  },
  {
    value: 'faith_based',
    label: 'Faith-based',
    hint: 'Islamiyyah and boarding on. Procurement stays off unless you need it.',
  },
  {
    value: 'community',
    label: 'Community',
    hint: 'Directory, attendance and fees. Payroll and campus extras stay off until needed.',
  },
  {
    value: 'other',
    label: 'Other',
    hint: 'Core school operations. Enable extras only when the campus uses them.',
  },
] as const;

interface TenantEntitlements {
  planCode: string;
  subscriptionStatus: string;
  modules: Record<string, boolean>;
  limits: Record<string, number | null>;
}

interface BranchSummary {
  id: string;
  code: string;
  name: string;
  status: string;
  city: string | null;
  stateCode: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

interface SettingValue {
  id: string;
  key: string;
  value: unknown;
  revision: number;
  scopeType: string;
}

interface DomainSummary {
  id: string;
  hostname: string;
  kind: 'subdomain' | 'custom';
  isPrimary: boolean;
  verifiedAt: string | null;
  dnsRecordName: string | null;
  dnsRecordValue: string | null;
  sslStatus?: string;
  sslProvider?: string | null;
  sslError?: string | null;
}

type DetailTab = 'overview' | 'branches' | 'domains' | 'entitlements' | 'settings' | 'support';

@Component({
  selector: 'pw-tenant-detail-page',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    PageHeaderComponent,
    RouterLink,
    LocationsMapComponent,
    IconComponent,
    SkeletonComponent,
  ],
  template: `
    <div class="pw-page">
    <pw-page-header
      [crumbs]="[
        { label: 'Home', link: '/' },
        { label: 'Schools', link: '/schools' },
        { label: tenant()?.displayName || 'School' }
      ]"
      [title]="tenant()?.displayName || 'School'"
      subtitle="Provisioning profile, campuses, domains, entitlements, and settings."
    >
      <a class="pw-button pw-button-secondary" routerLink="/schools">Back to Schools</a>
    </pw-page-header>

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    @if (tenant(); as school) {
      <section class="pw-profile-strip" aria-label="School profile">
        <div class="pw-detail-avatar" aria-hidden="true">{{ initials(school.displayName) }}</div>
        <div class="pw-profile-meta">
          <strong>{{ school.displayName }}</strong>
          <span>{{ school.primaryHostname || school.slug }}</span>
        </div>
        <div class="pw-profile-side">
          <span class="pw-pill" [attr.data-tone]="tone(school.status)">{{ statusLabel(school.status) }}</span>
          <div class="pw-profile-class">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="building" /></span>
            <div>
              <span>School type</span>
              <strong>{{ schoolTypeLabel(school.schoolType) }}</strong>
            </div>
          </div>
        </div>
      </section>

      <div class="pw-tabs" role="tablist" aria-label="School sections">
        @for (item of tabs(); track item.id) {
          <button
            type="button"
            role="tab"
            class="pw-tab"
            [class.is-active]="tab() === item.id"
            [attr.aria-selected]="tab() === item.id"
            (click)="tab.set(item.id)"
          >
            {{ item.label }}
          </button>
        }
      </div>

      @if (tab() === 'overview') {
        <div class="pw-kv-grid">
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>School</h2></header>
            <div class="pw-kv">
              <div class="pw-kv-row"><span>Name</span><strong>{{ school.displayName }}</strong></div>
              <div class="pw-kv-row"><span>Slug</span><strong>{{ school.slug }}</strong></div>
              <div class="pw-kv-row"><span>Primary host</span><strong>{{ school.primaryHostname || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Status</span><strong>{{ statusLabel(school.status) }}</strong></div>
              <div class="pw-kv-row"><span>Schema</span><strong>{{ school.schemaVersion || 'Pending' }}</strong></div>
            </div>
          </section>
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>Plan &amp; type</h2></header>
            <div class="pw-kv">
              <div class="pw-kv-row"><span>Plan</span><strong>{{ entitlements()?.planCode || school.planCode || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Subscription</span><strong>{{ entitlements()?.subscriptionStatus || '—' }}</strong></div>
              <div class="pw-kv-row"><span>School type</span><strong>{{ schoolTypeLabel(school.schoolType) }}</strong></div>
              <div class="pw-kv-row"><span>Campuses</span><strong>{{ branches().length }}</strong></div>
              <div class="pw-kv-row"><span>Domains</span><strong>{{ domains().length }}</strong></div>
            </div>
          </section>
        </div>

        <section class="pw-group pw-glass section-gap">
          <header class="pw-group-head">
            <h2>Campus map</h2>
            <p>{{ mapPins().length }} plotted</p>
          </header>
          <pw-locations-map
            [pins]="mapPins()"
            badgeTitle="Campuses"
            ariaLabel="Map of school campuses"
            [height]="320"
            [zoom]="12"
          />
        </section>

        <section class="pw-panel section-gap">
          <header class="pw-panel-head">
            <h2>School type</h2>
            <p>{{ packHint(school.schoolType) }}</p>
          </header>
          @if (auth.hasPermission('platform.tenants.lifecycle')) {
            <form class="pw-form" [formGroup]="schoolTypeForm" (ngSubmit)="saveSchoolType()">
              <div class="pw-inset">
                <label class="pw-field">
                  <span>Ownership category</span>
                  <span class="pw-select">
                    <select formControlName="schoolType">
                      @for (option of schoolTypeOptions; track option.value) {
                        <option [value]="option.value">{{ option.label }}</option>
                      }
                    </select>
                  </span>
                </label>
              </div>
              <div class="pw-panel-actions">
                <button
                  class="pw-button pw-button-primary"
                  type="submit"
                  [disabled]="schoolTypeForm.invalid || busySchoolType() || schoolTypeForm.pristine"
                >
                  {{ busySchoolType() ? 'Saving…' : 'Update type' }}
                </button>
              </div>
            </form>
          } @else {
            <p class="pw-hint" style="margin: 0">
              Government, private, faith-based, community, or other registration category.
            </p>
          }
        </section>
      }

      @if (tab() === 'branches') {
        @if (auth.hasPermission('platform.tenants.create')) {
          <section class="pw-panel section-gap">
            <header class="pw-panel-head"><h2>New branch</h2></header>
            <form class="pw-form" [formGroup]="branchForm" (ngSubmit)="createBranch()">
              <div class="pw-inset">
                <label class="pw-field">
                  <span>Code</span>
                  <input formControlName="code" placeholder="main" />
                </label>
                <label class="pw-field">
                  <span>Name</span>
                  <input formControlName="name" placeholder="Main Campus" />
                </label>
              </div>
              <div class="pw-panel-actions">
                <button class="pw-button pw-button-primary" type="submit" [disabled]="branchForm.invalid || creatingBranch()">
                  {{ creatingBranch() ? 'Creating…' : 'Create branch' }}
                </button>
              </div>
            </form>
          </section>
        }
        <section class="pw-table-section">
          <h2>Branches</h2>
          <p>{{ branches().length }} {{ branches().length === 1 ? 'campus' : 'campuses' }} under this school</p>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr><th>Name</th><th>Code</th><th>City</th><th>State</th><th>Status</th></tr>
              </thead>
              <tbody>
                @for (branch of branches(); track branch.id) {
                  <tr>
                    <td>{{ branch.name }}</td>
                    <td>{{ branch.code }}</td>
                    <td>{{ branch.city || '—' }}</td>
                    <td>{{ branch.stateCode || '—' }}</td>
                    <td><span class="pw-pill" [attr.data-tone]="tone(branch.status)">{{ statusLabel(branch.status) }}</span></td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="pw-table-empty">No branches yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'domains') {
        @if (auth.hasPermission('platform.domains.manage')) {
          <section class="pw-panel section-gap">
            <header class="pw-panel-head">
              <h2>Custom domain</h2>
              <p>The platform subdomain is always available. A custom domain is an alternative hostname.</p>
            </header>
            <form class="pw-form" [formGroup]="domainForm" (ngSubmit)="addDomain()">
              <div class="pw-inset">
                <label class="pw-field">
                  <span>Hostname</span>
                  <input formControlName="hostname" placeholder="portal.school.edu.ng" autocomplete="off" spellcheck="false" />
                </label>
              </div>
              <div class="pw-panel-actions">
                <button class="pw-button pw-button-primary" type="submit" [disabled]="domainForm.invalid || busyDomain()">
                  {{ busyDomain() ? 'Saving…' : 'Add custom domain' }}
                </button>
              </div>
            </form>
          </section>
        }
        <section class="pw-table-section">
          <h2>Domains</h2>
          <p>{{ domains().length }} {{ domains().length === 1 ? 'hostname' : 'hostnames' }}</p>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr><th>Hostname</th><th>Kind</th><th>Role</th><th>SSL</th><th>Verification</th><th></th></tr>
              </thead>
              <tbody>
                @for (domain of domains(); track domain.id) {
                  <tr>
                    <td>
                      <div class="pw-cell-stack">
                        <strong>{{ domain.hostname }}</strong>
                        @if (!domain.verifiedAt && domain.dnsRecordName) {
                          <span>TXT {{ domain.dnsRecordName }} = {{ domain.dnsRecordValue }}</span>
                        }
                        @if (domain.sslError) {
                          <span>{{ domain.sslError }}</span>
                        }
                      </div>
                    </td>
                    <td>{{ domain.kind === 'subdomain' ? 'Platform subdomain' : 'Custom domain' }}</td>
                    <td>{{ domain.isPrimary ? 'Primary' : 'Alternative' }}</td>
                    <td>{{ domain.sslStatus || 'none' }}</td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="domain.verifiedAt ? 'positive' : 'warning'">
                        {{ domain.verifiedAt ? 'Verified' : 'Pending' }}
                      </span>
                    </td>
                    <td>
                      <div class="pw-cell-actions">
                        @if (domain.verifiedAt) {
                          @if (domain.kind === 'custom' && auth.hasPermission('platform.domains.ssl')) {
                            <button type="button" class="pw-button pw-button-secondary row-action" (click)="issueSsl(domain.id)">
                              Issue SSL
                            </button>
                          }
                          @if (!domain.isPrimary && auth.hasPermission('platform.domains.manage')) {
                            <button type="button" class="pw-button pw-button-secondary row-action" (click)="setPrimaryDomain(domain.id)">
                              Make primary
                            </button>
                          }
                        } @else if (auth.hasPermission('platform.domains.manage')) {
                          <button type="button" class="pw-button pw-button-secondary row-action" (click)="verifyDomain(domain.id)">
                            Verify
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="pw-table-empty">No domains to show.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'entitlements') {
        <section class="pw-table-section">
          <h2>Modules</h2>
          <p>
            @if (entitlements(); as plan) {
              {{ plan.planCode }} · {{ plan.subscriptionStatus }}
            } @else {
              Entitlements are not available.
            }
          </p>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Module</th><th>Access</th></tr></thead>
              <tbody>
                @for (entry of moduleEntries(); track entry[0]) {
                  <tr>
                    <td>{{ entry[0] }}</td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="entry[1] ? 'positive' : 'danger'">
                        {{ entry[1] ? 'Enabled' : 'Off' }}
                      </span>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="2" class="pw-table-empty">No modules configured.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
        <section class="pw-table-section">
          <h2>Limits</h2>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Limit</th><th>Value</th></tr></thead>
              <tbody>
                @for (entry of limitEntries(); track entry[0]) {
                  <tr>
                    <td>{{ entry[0] }}</td>
                    <td><span class="pw-pill">{{ entry[1] == null ? 'Unlimited' : entry[1] }}</span></td>
                  </tr>
                } @empty {
                  <tr><td colspan="2" class="pw-table-empty">No limits configured.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'settings') {
        <section class="pw-table-section">
          <h2>School settings</h2>
          <p>{{ settings().length }} keys</p>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Key</th><th>Scope</th><th>Revision</th><th>Value</th></tr></thead>
              <tbody>
                @for (setting of settings(); track setting.id) {
                  <tr>
                    <td>{{ setting.key }}</td>
                    <td><span class="pw-pill">{{ setting.scopeType }}</span></td>
                    <td>{{ setting.revision }}</td>
                    <td><pre class="setting-json">{{ setting.value | json }}</pre></td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No settings stored yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'support' && auth.hasPermission('platform.tenants.impersonate')) {
        <section class="pw-panel">
          <header class="pw-panel-head">
            <h2>Support access</h2>
            <p>Every impersonation session is audited with the reason you give.</p>
          </header>
          <form class="pw-form" [formGroup]="impersonateForm" (ngSubmit)="impersonate()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Reason</span>
                <input formControlName="reason" placeholder="Support ticket #123" />
              </label>
              <label class="pw-field">
                <span>Staff email (optional)</span>
                <input formControlName="staffEmail" placeholder="defaults to school admin" />
              </label>
            </div>
            <div class="pw-panel-actions">
              <button class="pw-button pw-button-primary" type="submit" [disabled]="impersonateForm.invalid || busyImpersonate()">
                {{ busyImpersonate() ? 'Starting…' : 'Impersonate school staff' }}
              </button>
              @if (impersonation()) {
                <a class="pw-button pw-button-secondary" [href]="schoolImpersonationUrl()" target="_blank" rel="noopener">
                  Open school in impersonation mode
                </a>
              }
            </div>
          </form>
          @if (impersonation()) {
            <p class="pw-hint">
              Session ready for {{ impersonation()!['staff'] | json }} until {{ impersonation()!['expiresAt'] }}.
            </p>
          }
        </section>
      }
    } @else if (!error()) {
      <pw-skeleton preset="list" [rows]="4" />
    }
    </div>
  `,
  styles: [
    `
      .section-gap {
        margin-top: 16px;
      }
      .setting-json {
        margin: 0;
        white-space: pre-wrap;
        word-break: break-word;
        font-size: 12px;
        color: var(--pw-secondary);
      }
      .row-action {
        height: 30px;
        margin-top: 0;
        padding: 0 10px;
        font-size: 12px;
      }
    `,
  ],
})
export class TenantDetailPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);

  readonly tenant = signal<TenantSummary | null>(null);
  readonly entitlements = signal<TenantEntitlements | null>(null);
  readonly branches = signal<BranchSummary[]>([]);
  readonly domains = signal<DomainSummary[]>([]);
  readonly settings = signal<SettingValue[]>([]);
  readonly impersonation = signal<Record<string, unknown> | null>(null);
  readonly error = signal('');
  readonly creatingBranch = signal(false);
  readonly busyDomain = signal(false);
  readonly busyImpersonate = signal(false);
  readonly busySchoolType = signal(false);
  readonly schoolTypeOptions = SCHOOL_TYPE_OPTIONS;
  readonly tab = signal<DetailTab>('overview');

  readonly tabs = computed(() => {
    const items: Array<{ id: DetailTab; label: string }> = [
      { id: 'overview', label: 'Overview' },
      { id: 'branches', label: 'Branches' },
    ];
    if (
      this.auth.hasPermission('platform.domains.manage') ||
      this.auth.hasPermission('platform.domains.ssl')
    ) {
      items.push({ id: 'domains', label: 'Domains' });
    }
    items.push({ id: 'entitlements', label: 'Entitlements' }, { id: 'settings', label: 'Settings' });
    if (this.auth.hasPermission('platform.tenants.impersonate')) {
      items.push({ id: 'support', label: 'Support access' });
    }
    return items;
  });

  readonly schoolTypeForm = this.fb.nonNullable.group({
    schoolType: ['government', Validators.required],
  });

  readonly mapPins = computed((): LocationMapPin[] => {
    const pins: LocationMapPin[] = [];
    for (const branch of this.branches()) {
      const geo =
        branch.latitude != null && branch.longitude != null
          ? { latitude: branch.latitude, longitude: branch.longitude }
          : coordsForCity(branch.city);
      if (!geo) {
        continue;
      }
      pins.push({
        id: branch.id,
        label: branch.name,
        latitude: geo.latitude,
        longitude: geo.longitude,
        detail: branch.city
          ? `${branch.code} · ${branch.city}`
          : `${branch.code} · ${branch.status}`,
      });
    }
    return pins;
  });

  readonly branchForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    name: ['', Validators.required],
  });

  readonly domainForm = this.fb.nonNullable.group({
    hostname: ['', [Validators.required, Validators.minLength(3)]],
  });

  readonly impersonateForm = this.fb.nonNullable.group({
    reason: ['Support investigation', Validators.required],
    staffEmail: [''],
  });

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.error.set('Missing school id');
      return;
    }
    this.load(id);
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
        return null;
    }
  }

  statusLabel(status: string) {
    return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unknown';
  }

  moduleEntries() {
    return Object.entries(this.entitlements()?.modules ?? {});
  }

  limitEntries() {
    return Object.entries(this.entitlements()?.limits ?? {});
  }

  schoolTypeLabel(code?: string | null) {
    const match = SCHOOL_TYPE_OPTIONS.find((option) => option.value === code);
    return match?.label ?? (code ? code : 'Government');
  }

  packHint(code?: string | null) {
    const match = SCHOOL_TYPE_OPTIONS.find((option) => option.value === code);
    return match?.hint ?? SCHOOL_TYPE_OPTIONS[0].hint;
  }

  load(id: string) {
    this.http.get<TenantSummary>(`${API_BASE}/platform/tenants/${id}`).subscribe({
      next: (tenant) => {
        this.tenant.set(tenant);
        this.schoolTypeForm.reset({ schoolType: tenant.schoolType || 'government' });
      },
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load school'),
    });
    this.http.get<TenantEntitlements>(`${API_BASE}/platform/tenants/${id}/entitlements`).subscribe({
      next: (value) => this.entitlements.set(value),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load entitlements'),
    });
    this.http.get<BranchSummary[]>(`${API_BASE}/platform/tenants/${id}/branches`).subscribe({
      next: (rows) => this.branches.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load branches'),
    });
    this.http.get<SettingValue[]>(`${API_BASE}/platform/tenants/${id}/settings`).subscribe({
      next: (rows) => this.settings.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load settings'),
    });
    if (
      this.auth.hasPermission('platform.domains.manage') ||
      this.auth.hasPermission('platform.domains.ssl')
    ) {
      this.http.get<DomainSummary[]>(`${API_BASE}/platform/tenants/${id}/domains`).subscribe({
        next: (rows) => this.domains.set(rows),
        error: (err) => this.error.set(err?.error?.message ?? 'Failed to load domains'),
      });
    }
  }

  saveSchoolType() {
    const tenant = this.tenant();
    if (!tenant || this.schoolTypeForm.invalid) {
      return;
    }
    this.busySchoolType.set(true);
    this.http
      .put<TenantSummary>(`${API_BASE}/platform/tenants/${tenant.id}/school-type`, {
        schoolType: this.schoolTypeForm.getRawValue().schoolType,
      })
      .subscribe({
        next: (updated) => {
          this.busySchoolType.set(false);
          this.tenant.set(updated);
          this.schoolTypeForm.reset({ schoolType: updated.schoolType || 'government' });
          this.error.set('');
        },
        error: (err) => {
          this.busySchoolType.set(false);
          this.error.set(err?.error?.message ?? 'Failed to update school type');
        },
      });
  }

  addDomain() {
    const tenant = this.tenant();
    if (!tenant || this.domainForm.invalid) {
      return;
    }
    this.busyDomain.set(true);
    this.http
      .post<DomainSummary>(`${API_BASE}/platform/tenants/${tenant.id}/domains`, {
        hostname: this.domainForm.getRawValue().hostname,
      })
      .subscribe({
        next: () => {
          this.busyDomain.set(false);
          this.domainForm.reset({ hostname: '' });
          this.load(tenant.id);
        },
        error: (err) => {
          this.busyDomain.set(false);
          this.error.set(err?.error?.message ?? 'Domain create failed');
        },
      });
  }

  verifyDomain(domainId: string) {
    const tenant = this.tenant();
    if (!tenant) {
      return;
    }
    this.busyDomain.set(true);
    this.http
      .post<DomainSummary>(`${API_BASE}/platform/tenants/${tenant.id}/domains/${domainId}/verify`, {})
      .subscribe({
        next: () => {
          this.busyDomain.set(false);
          this.load(tenant.id);
        },
        error: (err) => {
          this.busyDomain.set(false);
          this.error.set(err?.error?.message ?? 'Domain verify failed');
        },
      });
  }

  async setPrimaryDomain(domainId: string) {
    const tenant = this.tenant();
    if (!tenant) {
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Set primary domain?',
      message: 'School and family portals will resolve through this hostname as the primary address.',
      confirmLabel: 'Set primary',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    this.busyDomain.set(true);
    this.http
      .post<DomainSummary>(`${API_BASE}/platform/tenants/${tenant.id}/domains/${domainId}/primary`, {})
      .subscribe({
        next: () => {
          this.busyDomain.set(false);
          this.load(tenant.id);
        },
        error: (err) => {
          this.busyDomain.set(false);
          this.error.set(err?.error?.message ?? 'Failed to set primary domain');
        },
      });
  }

  async issueSsl(domainId: string) {
    const tenant = this.tenant();
    if (!tenant) {
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Issue SSL certificate?',
      message: 'Starts certificate issuance for this domain. Public DNS must already point here.',
      confirmLabel: 'Issue SSL',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    this.busyDomain.set(true);
    this.http
      .post(`${API_BASE}/platform/tenants/${tenant.id}/domains/${domainId}/ssl/issue`, {})
      .subscribe({
        next: () => {
          this.busyDomain.set(false);
          this.load(tenant.id);
        },
        error: (err) => {
          this.busyDomain.set(false);
          this.error.set(err?.error?.message ?? 'SSL issuance failed');
        },
      });
  }

  schoolImpersonationUrl(): string {
    const result = this.impersonation();
    const host = String(result?.['tenantHost'] ?? '');
    const origin = this.schoolOriginForHost(host);
    if (!result) {
      return `${origin}/login`;
    }
    const params = new URLSearchParams({
      impersonate: '1',
      code: String(result['exchangeCode'] ?? ''),
      host,
    });
    return `${origin}/login?${params.toString()}`;
  }

  private schoolOriginForHost(tenantHost: string): string {
    const configured = (globalThis as { PW_SCHOOL_ORIGIN?: string }).PW_SCHOOL_ORIGIN?.trim();
    if (configured) {
      return configured.replace(/\/$/, '');
    }
    const host = tenantHost.trim().toLowerCase();
    if (host && (host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1')) {
      return `http://${host}:4301`;
    }
    if (host) {
      return `https://${host}`;
    }
    return 'http://localhost:4301';
  }

  async impersonate() {
    const tenant = this.tenant();
    if (!tenant || this.impersonateForm.invalid) {
      return;
    }
    const value = this.impersonateForm.getRawValue();
    const ok = await this.confirm.ask({
      title: 'Start impersonation?',
      message: `Open an audited support session on ${tenant.displayName}. Actions will run as the selected staff account.`,
      confirmLabel: 'Start session',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    this.busyImpersonate.set(true);
    this.http
      .post<Record<string, unknown>>(`${API_BASE}/platform/tenants/${tenant.id}/impersonate`, {
        reason: value.reason,
        staffEmail: value.staffEmail || undefined,
      })
      .subscribe({
        next: (result) => {
          this.busyImpersonate.set(false);
          this.impersonation.set(result);
        },
        error: (err) => {
          this.busyImpersonate.set(false);
          this.error.set(err?.error?.message ?? 'Impersonation failed');
        },
      });
  }

  createBranch() {
    const tenant = this.tenant();
    if (!tenant || this.branchForm.invalid) {
      return;
    }
    this.creatingBranch.set(true);
    this.http
      .post<BranchSummary>(`${API_BASE}/platform/tenants/${tenant.id}/branches`, this.branchForm.getRawValue())
      .subscribe({
        next: () => {
          this.creatingBranch.set(false);
          this.branchForm.reset({ code: '', name: '' });
          this.load(tenant.id);
        },
        error: (err) => {
          this.creatingBranch.set(false);
          this.error.set(err?.error?.message ?? 'Branch create failed');
        },
      });
  }
}
