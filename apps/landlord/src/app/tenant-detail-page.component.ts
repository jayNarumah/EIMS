import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface TenantSummary {
  id: string;
  slug: string;
  displayName: string;
  status: string;
  primaryHostname: string | null;
  planCode: string | null;
  schemaVersion: string | null;
}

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
}

@Component({
  selector: 'pw-tenant-detail-page',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, PageHeaderComponent, RouterLink],
  template: `
    <p style="margin: 0 0 1rem"><a routerLink="/tenants">← Tenants</a></p>

    @if (tenant()) {
      <pw-page-header
        brand="Control plane"
        [title]="tenant()!.displayName"
        [subtitle]="tenant()!.primaryHostname || tenant()!.slug"
      />
    }

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <div class="pw-stack">
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Entitlements</h2>
          @if (entitlements()) {
            <p>{{ entitlements()!.planCode }} · {{ entitlements()!.subscriptionStatus }}</p>
          }
        </header>
        @if (entitlements()) {
          <ul class="pw-list">
            @for (entry of moduleEntries(); track entry[0]) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>{{ entry[0] }}</strong>
                  <span>Module</span>
                </div>
                <span class="pw-pill" [attr.data-tone]="entry[1] ? 'positive' : 'danger'">
                  {{ entry[1] ? 'Enabled' : 'Off' }}
                </span>
              </li>
            }
            @for (entry of limitEntries(); track entry[0]) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>{{ entry[0] }}</strong>
                  <span>Limit</span>
                </div>
                <span class="pw-pill">{{ entry[1] == null ? 'Unlimited' : entry[1] }}</span>
              </li>
            }
          </ul>
        }
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Branches</h2>
          <p>{{ branches().length }}</p>
        </header>
        @if (auth.hasPermission('platform.tenants.create')) {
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
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="branchForm.invalid || creatingBranch()">
              {{ creatingBranch() ? 'Creating…' : 'Create branch' }}
            </button>
          </form>
        }
        <ul class="pw-list" style="margin-top: 0.75rem">
          @for (branch of branches(); track branch.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ branch.name }}</strong>
                <span>{{ branch.code }} · {{ branch.city || 'No city' }}</span>
              </div>
              <span class="pw-pill">{{ branch.status }}</span>
            </li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Domains</h2>
          <p>{{ domains().length }}</p>
        </header>
        <p class="pw-hint" style="margin: 0 0 0.75rem">
          Platform subdomain is always available. Add a custom domain as an alternative access hostname.
        </p>
        @if (auth.hasPermission('platform.domains.manage')) {
          <form class="pw-form" [formGroup]="domainForm" (ngSubmit)="addDomain()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Custom domain</span>
                <input formControlName="hostname" placeholder="portal.school.edu.ng" autocomplete="off" spellcheck="false" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="domainForm.invalid || busyDomain()">
              {{ busyDomain() ? 'Saving…' : 'Add custom domain' }}
            </button>
          </form>
        }
        <ul class="pw-list" style="margin-top: 0.75rem">
          @for (domain of domains(); track domain.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ domain.hostname }}</strong>
                <span>
                  {{ domain.kind === 'subdomain' ? 'Platform subdomain' : 'Custom domain' }}
                  · {{ domain.isPrimary ? 'Primary' : 'Alternative' }}
                  @if (!domain.verifiedAt && domain.dnsRecordName) {
                    · TXT {{ domain.dnsRecordName }} = {{ domain.dnsRecordValue }}
                  }
                </span>
              </div>
              <div class="domain-actions">
                @if (domain.verifiedAt) {
                  <span class="pw-pill" data-tone="positive">Verified</span>
                  @if (!domain.isPrimary && auth.hasPermission('platform.domains.manage')) {
                    <button type="button" class="pw-button pw-button-secondary" (click)="setPrimaryDomain(domain.id)">
                      Make primary
                    </button>
                  }
                } @else if (auth.hasPermission('platform.domains.manage')) {
                  <button type="button" class="pw-button pw-button-secondary" (click)="verifyDomain(domain.id)">
                    Verify
                  </button>
                } @else {
                  <span class="pw-pill" data-tone="warning">Pending</span>
                }
              </div>
            </li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Tenant settings</h2>
          <p>{{ settings().length }} keys</p>
        </header>
        <ul class="pw-list">
          @for (setting of settings(); track setting.id) {
            <li class="pw-row">
              <div class="pw-row-copy" style="grid-column: 1 / -1">
                <strong>{{ setting.key }}</strong>
                <span>{{ setting.scopeType }} · rev {{ setting.revision }}</span>
                <pre class="setting-json">{{ setting.value | json }}</pre>
              </div>
            </li>
          }
        </ul>
      </section>
    </div>
  `,
  styles: [
    `
      .setting-json {
        margin: 0.35rem 0 0;
        white-space: pre-wrap;
        word-break: break-word;
        font-size: 12px;
        color: var(--pw-secondary);
      }
      .domain-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
        align-items: center;
        justify-content: flex-end;
      }
      .domain-actions .pw-button {
        height: 30px;
        margin-top: 0;
        padding: 0 10px;
        font-size: 12px;
      }
      a {
        color: var(--pw-accent);
        text-decoration: none;
      }
    `,
  ],
})
export class TenantDetailPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly tenant = signal<TenantSummary | null>(null);
  readonly entitlements = signal<TenantEntitlements | null>(null);
  readonly branches = signal<BranchSummary[]>([]);
  readonly domains = signal<DomainSummary[]>([]);
  readonly settings = signal<SettingValue[]>([]);
  readonly error = signal('');
  readonly creatingBranch = signal(false);
  readonly busyDomain = signal(false);

  readonly branchForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    name: ['', Validators.required],
  });

  readonly domainForm = this.fb.nonNullable.group({
    hostname: ['', [Validators.required, Validators.minLength(3)]],
  });

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.error.set('Missing tenant id');
      return;
    }
    this.load(id);
  }

  moduleEntries() {
    return Object.entries(this.entitlements()?.modules ?? {});
  }

  limitEntries() {
    return Object.entries(this.entitlements()?.limits ?? {});
  }

  load(id: string) {
    this.http.get<TenantSummary>(`${API_BASE}/platform/tenants/${id}`).subscribe({
      next: (tenant) => this.tenant.set(tenant),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load tenant'),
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
    if (this.auth.hasPermission('platform.domains.manage')) {
      this.http.get<DomainSummary[]>(`${API_BASE}/platform/tenants/${id}/domains`).subscribe({
        next: (rows) => this.domains.set(rows),
        error: (err) => this.error.set(err?.error?.message ?? 'Failed to load domains'),
      });
    }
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

  setPrimaryDomain(domainId: string) {
    const tenant = this.tenant();
    if (!tenant) {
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
