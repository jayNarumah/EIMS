import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { IconComponent, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';

interface StaffMember {
  id: string;
  email: string;
  displayName: string;
  employeeCode: string | null;
  employmentStatus: string;
  homeBranchId: string | null;
  hireDate?: string | null;
  staffCategory?: string;
  jobTitle?: string | null;
}

const STAFF_CATEGORY_LABELS: Record<string, string> = {
  teaching: 'Teaching',
  non_teaching: 'Non-teaching',
};

const PERMISSION_PREVIEW = 12;

@Component({
  selector: 'pw-profile-page',
  standalone: true,
  imports: [PageHeaderComponent, IconComponent, RouterLink],
  template: `
    <pw-page-header
      [crumbs]="[
        { label: 'Home', link: '/' },
        { label: 'Profile' }
      ]"
      title="Your profile"
      subtitle="Account details, access summary, and employment record when available."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    @if (user(); as account) {
      <section class="pw-profile-strip" aria-label="Signed-in account">
        <div class="pw-detail-avatar" aria-hidden="true">{{ initials(account.displayName) }}</div>
        <div class="pw-profile-meta">
          <strong>{{ account.displayName }}</strong>
          <span>{{ account.email }}</span>
          @if (branches.selected(); as campus) {
            <span class="pw-profile-campus">{{ campus.name }}</span>
          }
        </div>
        <div class="pw-profile-side">
          @if (auth.isImpersonating()) {
            <span class="pw-pill" data-tone="warning">Impersonating</span>
          }
          @if (staffRecord(); as record) {
            <span class="pw-pill" [attr.data-tone]="record.employmentStatus === 'active' ? 'positive' : null">
              {{ employmentLabel(record.employmentStatus) }}
            </span>
          }
          @if (auth.hasPermission('attendance.self.checkin')) {
            <a class="pw-button pw-button-secondary" routerLink="/attendance">Mark attendance</a>
          }
        </div>
      </section>

      <div class="pw-kv-grid">
        <section class="pw-panel">
          <header class="pw-panel-head"><h2>Account</h2></header>
          <div class="pw-kv">
            <div class="pw-kv-row"><span>Name</span><strong>{{ account.displayName }}</strong></div>
            <div class="pw-kv-row"><span>Email</span><strong>{{ account.email }}</strong></div>
            <div class="pw-kv-row">
              <span>Working campus</span>
              <strong>{{ branches.selected()?.name || '—' }}</strong>
            </div>
            <div class="pw-kv-row">
              <span>School host</span>
              <strong>{{ auth.tenantHost() || '—' }}</strong>
            </div>
          </div>
        </section>

        <section class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Access</h2>
              <p>{{ permissionCount() }} permission{{ permissionCount() === 1 ? '' : 's' }} on this session</p>
            </div>
            @if (extraPermissionCount() > 0 || showAllPermissions()) {
              <button type="button" class="pw-button pw-button-secondary" (click)="showAllPermissions.set(!showAllPermissions())">
                {{ showAllPermissions() ? 'Show less' : 'Show all' }}
              </button>
            }
          </header>
          <div class="pw-kv">
            <div class="pw-kv-row pw-kv-row-stack">
              <span>Permissions</span>
              @if (permissionCount()) {
                <div class="pw-perm-chips" role="list">
                  @for (code of visiblePermissions(); track code) {
                    <span class="pw-pill" role="listitem">{{ code }}</span>
                  }
                </div>
              } @else {
                <strong>—</strong>
              }
            </div>
          </div>
        </section>

        <section class="pw-panel">
          <header class="pw-panel-head"><h2>Security</h2></header>
          <div class="pw-kv pw-security-links">
            <a class="pw-security-link" routerLink="/settings" fragment="settings-security">
              <span class="pw-glyph" aria-hidden="true"><pw-icon name="lock" /></span>
              <div>
                <strong>Passkeys</strong>
                <span>Register or remove device sign-in keys</span>
              </div>
            </a>
            <a class="pw-security-link" routerLink="/settings" fragment="settings-security">
              <span class="pw-glyph" aria-hidden="true"><pw-icon name="monitor" /></span>
              <div>
                <strong>Staff MFA</strong>
                <span>Enrol TOTP for your account</span>
              </div>
            </a>
          </div>
        </section>

        @if (auth.hasPermission('hr.staff.view')) {
          <section class="pw-panel pw-panel-wide">
            <header class="pw-panel-head">
              <div>
                <h2>Employment</h2>
                <p>From your school HR record</p>
              </div>
              @if (staffLoading()) {
                <span class="pw-muted-label">Loading…</span>
              }
            </header>
            @if (staffRecord(); as record) {
              <div class="pw-kv">
                <div class="pw-kv-row"><span>Job title</span><strong>{{ record.jobTitle || '—' }}</strong></div>
                <div class="pw-kv-row">
                  <span>Category</span>
                  <strong>{{ categoryLabel(record.staffCategory) }}</strong>
                </div>
                <div class="pw-kv-row">
                  <span>Home branch</span>
                  <strong>{{ branchName(record.homeBranchId) }}</strong>
                </div>
                <div class="pw-kv-row"><span>Hire date</span><strong>{{ formatDateOnly(record.hireDate) }}</strong></div>
                <div class="pw-kv-row">
                  <span>Employment status</span>
                  <strong>{{ employmentLabel(record.employmentStatus) }}</strong>
                </div>
                @if (record.employeeCode) {
                  <div class="pw-kv-row"><span>Employee code</span><strong>{{ record.employeeCode }}</strong></div>
                }
              </div>
            } @else if (!staffLoading()) {
              <p class="pw-panel-note">
                No HR staff record matched this account. If you expect one, ask an administrator to link your email.
              </p>
            }
          </section>
        }
      </div>
    }
  `,
  styles: [
    `
      .pw-profile-strip {
        margin-bottom: 20px;
        background:
          linear-gradient(135deg, color-mix(in srgb, var(--pw-accent) 8%, transparent), transparent 55%),
          var(--pw-elevated, #fff);
      }
      .pw-profile-campus {
        font-size: 12px;
        color: var(--pw-muted, var(--pw-secondary));
      }
      .pw-profile-side {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
      }
      .pw-kv-row-stack {
        align-items: flex-start;
      }
      .pw-kv-row-stack > span {
        padding-top: 4px;
      }
      .pw-perm-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        justify-content: flex-end;
        max-width: 100%;
      }
      .pw-perm-chips .pw-pill {
        font-size: 11px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-weight: 500;
        letter-spacing: -0.01em;
      }
      .pw-perm-more {
        color: var(--pw-secondary);
        background: var(--pw-fill);
      }
      .pw-security-links {
        gap: 0;
      }
      .pw-security-link {
        display: grid;
        grid-template-columns: auto 1fr auto;
        gap: 12px;
        align-items: center;
        padding: 12px 0;
        border-bottom: 1px solid var(--pw-separator);
        color: inherit;
        text-decoration: none;
      }
      .pw-security-link:last-child {
        border-bottom: 0;
      }
      .pw-security-link:hover strong {
        color: var(--pw-accent-deep);
      }
      .pw-security-link div {
        display: grid;
        gap: 2px;
        min-width: 0;
      }
      .pw-security-link span {
        font-size: 12px;
        color: var(--pw-secondary);
      }
      .pw-security-link::after {
        content: '›';
        color: var(--pw-tertiary);
        font-size: 18px;
        line-height: 1;
      }
      .pw-panel-wide {
        grid-column: 1 / -1;
      }
      .pw-panel-note {
        margin: 0;
        padding: 4px 0 8px;
        color: var(--pw-secondary);
        font-size: 14px;
        line-height: 1.5;
      }
      .pw-muted-label {
        font-size: 13px;
        color: var(--pw-secondary);
      }
    `,
  ],
})
export class ProfilePageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly auth = inject(AuthService);
  readonly branches = inject(BranchContextService);

  readonly error = signal('');
  readonly staffLoading = signal(false);
  readonly staffRecord = signal<StaffMember | null>(null);
  readonly showAllPermissions = signal(false);

  readonly user = computed(() => this.auth.user());

  readonly sortedPermissions = computed(() => {
    const list = this.auth.user()?.permissions ?? [];
    return [...list].sort((a, b) => a.localeCompare(b));
  });

  readonly permissionCount = computed(() => this.sortedPermissions().length);

  readonly visiblePermissions = computed(() =>
    this.showAllPermissions()
      ? this.sortedPermissions()
      : this.sortedPermissions().slice(0, PERMISSION_PREVIEW),
  );

  readonly extraPermissionCount = computed(() =>
    Math.max(0, this.sortedPermissions().length - PERMISSION_PREVIEW),
  );

  ngOnInit() {
    void this.branches.ensureLoaded();
    if (this.auth.hasPermission('hr.staff.view')) {
      this.loadStaffRecord();
    }
  }

  initials(name: string) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[1] || '')).toUpperCase();
  }

  categoryLabel(category?: string | null) {
    if (!category) {
      return '—';
    }
    return STAFF_CATEGORY_LABELS[category] ?? category.replace(/_/g, ' ');
  }

  employmentLabel(status: string) {
    if (!status) {
      return '—';
    }
    return status.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  formatDateOnly(value?: string | null) {
    if (!value) {
      return '—';
    }
    const date = new Date(value.includes('T') ? value : `${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
  }

  branchName(branchId: string | null | undefined): string {
    if (!branchId) {
      return 'Institution-wide';
    }
    const name = this.branches.branches().find((b) => b.id === branchId)?.name;
    return name ?? '—';
  }

  private loadStaffRecord() {
    const account = this.auth.user();
    if (!account) {
      return;
    }
    this.staffLoading.set(true);
    this.error.set('');
    this.http.get<StaffMember[]>(`${API_BASE}/tenant/hr/staff`).subscribe({
      next: (rows) => {
        const emailKey = account.email.trim().toLowerCase();
        const match =
          rows.find((row) => row.id === account.id) ??
          rows.find((row) => row.email.trim().toLowerCase() === emailKey) ??
          null;
        this.staffRecord.set(match);
        this.staffLoading.set(false);
      },
      error: (err) => {
        this.staffLoading.set(false);
        this.error.set(err?.error?.message ?? 'Could not load employment record');
      },
    });
  }
}