import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { IconComponent, PageHeaderComponent } from '@plentywise/ui';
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
  createdAt: string;
}

type LifecycleAction = 'suspend' | 'restore' | 'archive';

@Component({
  selector: 'pw-tenants-page',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, PageHeaderComponent, IconComponent, RouterLink],
  template: `
    <pw-page-header
      brand="Control plane"
      title="Tenants"
      subtitle="Provision an isolated database and manage activation lifecycle for each institution."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <div class="pw-columns">
      @if (auth.hasPermission('platform.tenants.create')) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New institution</h2>
          </header>
          <form class="pw-form" [formGroup]="form" (ngSubmit)="create()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Slug</span>
                <input formControlName="slug" autocomplete="off" spellcheck="false" placeholder="alhikmah" />
                @if (form.controls.slug.dirty && form.controls.slug.hasError('pattern')) {
                  <span class="pw-field-error">Use lowercase letters, numbers, and hyphens.</span>
                }
              </label>
              <label class="pw-field">
                <span>Display name</span>
                <input formControlName="displayName" autocomplete="organization" placeholder="Al-Hikmah Schools" />
              </label>
              <label class="pw-field">
                <span>Primary hostname</span>
                <input
                  formControlName="primaryHostname"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="alhikmah.school.plentywise.local"
                />
              </label>
              <label class="pw-field">
                <span>Plan</span>
                <span class="pw-select">
                  <select formControlName="planCode">
                    <option value="starter">Starter</option>
                    <option value="professional">Professional</option>
                    <option value="enterprise">Enterprise</option>
                    <option value="pay_once">Pay once</option>
                  </select>
                </span>
              </label>
            </div>
            <p class="pw-hint">Each institution is stored in its own database.</p>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || creating()">
              {{ creating() ? 'Provisioning…' : 'Provision' }}
            </button>
          </form>
        </section>
      }

      <section class="pw-group pw-glass" [attr.aria-busy]="loading()">
        <header class="pw-group-head">
          <h2>Directory</h2>
          @if (!loading()) {
            <p>{{ directoryCount() }}</p>
          }
        </header>

        @if (loading()) {
          <div class="pw-skeletons" aria-hidden="true">
            <div class="pw-skeleton"></div>
            <div class="pw-skeleton"></div>
            <div class="pw-skeleton"></div>
          </div>
        } @else if (error() && !tenants().length) {
          <div class="pw-empty">
            <span class="pw-glyph"><pw-icon name="building" /></span>
            <strong>Directory unavailable</strong>
            <p>The tenant list could not be loaded.</p>
            <button type="button" class="pw-button pw-button-secondary" (click)="reload()">Try again</button>
          </div>
        } @else if (!tenants().length) {
          <div class="pw-empty">
            <span class="pw-glyph"><pw-icon name="building" /></span>
            <strong>No institutions yet</strong>
            <p>Provision a tenant to give a school its own database and hostname.</p>
          </div>
        } @else {
          <label class="pw-search">
            <pw-icon name="search" />
            <input
              type="search"
              placeholder="Search"
              [value]="query()"
              (input)="onQuery($event)"
              aria-label="Search tenants"
            />
          </label>
          @if (!visible().length) {
            <div class="pw-empty">
              <strong>No matches</strong>
              <p>Try another name, slug, or hostname.</p>
            </div>
          } @else {
            <ul class="pw-list">
              @for (tenant of visible(); track tenant.id) {
                <li class="pw-row" [attr.title]="rowTitle(tenant)">
                  <span class="pw-avatar" aria-hidden="true">{{ initials(tenant.displayName) }}</span>
                  <div class="pw-row-copy">
                    <strong><a [routerLink]="['/tenants', tenant.id]">{{ tenant.displayName }}</a></strong>
                    <span>{{ tenant.primaryHostname || tenant.slug }} · {{ tenant.status }}</span>
                    @if (auth.hasPermission('platform.tenants.lifecycle')) {
                      <div class="lifecycle-actions">
                        @for (action of actionsFor(tenant.status); track action) {
                          <button
                            type="button"
                            class="pw-button pw-button-secondary"
                            [disabled]="busyId() === tenant.id"
                            (click)="lifecycle(tenant, action)"
                          >
                            {{ labelFor(action) }}
                          </button>
                        }
                      </div>
                    }
                  </div>
                  <span class="pw-pill" [attr.data-tone]="tone(tenant.status)">{{ statusLabel(tenant.status) }}</span>
                </li>
              }
            </ul>
          }
        }
      </section>
    </div>
  `,
  styles: [
    `
      .lifecycle-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
        margin-top: 0.45rem;
      }
      .lifecycle-actions .pw-button {
        height: 30px;
        margin-top: 0;
        padding: 0 10px;
        font-size: 12px;
      }
    `,
  ],
})
export class TenantsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly tenants = signal<TenantSummary[]>([]);
  readonly loading = signal(true);
  readonly creating = signal(false);
  readonly busyId = signal<string | null>(null);
  readonly error = signal('');
  readonly query = signal('');

  readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    const rows = this.tenants();
    if (!q) {
      return rows;
    }
    return rows.filter((tenant) =>
      [tenant.displayName, tenant.slug, tenant.primaryHostname, tenant.status, tenant.planCode]
        .filter((value) => !!value)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  });

  readonly directoryCount = computed(() => {
    const total = this.tenants().length;
    const shown = this.visible().length;
    const noun = total === 1 ? 'institution' : 'institutions';
    if (this.query().trim() && shown !== total) {
      return `${shown} of ${total}`;
    }
    return `${total} ${noun}`;
  });

  readonly form = this.fb.nonNullable.group({
    slug: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    displayName: ['', Validators.required],
    primaryHostname: ['', Validators.required],
    planCode: ['starter', Validators.required],
  });

  ngOnInit() {
    this.reload();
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

  rowTitle(tenant: TenantSummary) {
    const plan = this.planLabel(tenant.planCode);
    const schema = tenant.schemaVersion ? `Schema ${tenant.schemaVersion}` : 'Schema pending';
    const detail = plan ? `${plan} · ${schema}` : schema;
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
        this.error.set(err?.error?.message ?? err?.message ?? 'Failed to load tenants');
      },
    });
  }

  create() {
    if (this.form.invalid) {
      return;
    }
    this.creating.set(true);
    this.http.post<TenantSummary>(`${API_BASE}/platform/tenants`, this.form.getRawValue()).subscribe({
      next: () => {
        this.creating.set(false);
        this.form.reset({ planCode: 'starter' });
        this.reload();
      },
      error: (err) => {
        this.creating.set(false);
        this.error.set(err?.error?.message ?? err?.message ?? 'Provisioning failed');
      },
    });
  }

  lifecycle(tenant: TenantSummary, action: LifecycleAction) {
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
          this.error.set(err?.error?.message ?? err?.message ?? `Failed to ${action} tenant`);
        },
      });
  }
}
