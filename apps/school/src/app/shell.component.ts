import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  BrandingService,
  ConfirmHostComponent,
  ConfirmService,
  FrameComponent,
  IconComponent,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { InstitutionProfileService } from './institution-profile.service';
import { BranchContextService } from './branch-context.service';
import { TenantBrandingLoader } from './tenant-branding.loader';
import { filterSchoolNav } from './nav-catalog';

interface SearchHit {
  kind: 'student' | 'staff' | 'class';
  id: string;
  label: string;
  detail: string;
  route: string;
}

@Component({
  selector: 'pw-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, FrameComponent, IconComponent, ConfirmHostComponent],
  template: `
    <pw-confirm-host />
    <pw-frame
      [product]="branding.branding().shortName"
      workspace="Campus"
      [markSrc]="branding.branding().logoMarkUrl"
      [short]="shortNav()"
    >
      <nav pwNav aria-label="Primary">
        @for (item of navItems(); track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="is-active"
            [routerLinkActiveOptions]="item.exact ? { exact: true } : { exact: false }"
            class="pw-nav-item"
            [attr.data-tooltip]="item.label"
          >
            <pw-icon [name]="item.icon" />
            <span>{{ item.label }}</span>
          </a>
        }
      </nav>

      <div pwFoot>
        @if (branches.branches().length) {
          <div class="pw-branch-card">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="building" /></span>
            <select
              [value]="branches.branchId() ?? ''"
              (change)="onBranchChange($event)"
              [attr.aria-label]="'Working branch'"
            >
              @for (branch of branches.branches(); track branch.id) {
                <option [value]="branch.id">{{ branch.name }}</option>
              }
            </select>
          </div>
        }
      </div>

      <div pwTopbarCenter>
        <div class="pw-topbar-search-wrap">
          <label class="pw-topbar-search">
            <pw-icon name="search" />
            <input
              type="search"
              [value]="searchQuery()"
              (input)="onSearchInput($any($event.target).value || '')"
              (keydown.enter)="goFirstHit()"
              (focus)="searchOpen.set(true)"
              placeholder="Search students, staff, classes…"
              aria-label="Search"
            />
          </label>
          @if (searchOpen() && searchQuery().trim().length >= 2) {
            <div class="pw-search-panel" role="listbox">
              @for (hit of searchHits(); track hit.kind + hit.id) {
                <button type="button" class="pw-search-hit" (click)="openHit(hit)">
                  <strong>{{ hit.label }}</strong>
                  <span>{{ hit.detail }}</span>
                </button>
              } @empty {
                <p class="pw-search-empty">No matches</p>
              }
            </div>
          }
        </div>
      </div>

      <div pwTopbar class="pw-topbar-account">
        @if (auth.isImpersonating()) {
          <span class="pw-pill" data-tone="warning">Impersonating</span>
        }
        <button
          type="button"
          class="pw-topbar-bell"
          [attr.aria-label]="auditPreview().length ? 'Recent audit activity' : 'No recent notices'"
          title="Recent audit"
          (click)="openAudit()"
        >
          <pw-icon name="bell" />
          @if (auditPreview().length) {
            <span class="pw-topbar-dot" aria-hidden="true"></span>
          }
        </button>
        <a routerLink="/profile" class="pw-topbar-profile" title="Your profile" aria-label="Open your profile">
          <span class="pw-topbar-avatar" aria-hidden="true">{{ initials }}</span>
          <div class="pw-topbar-meta">
            <strong>{{ auth.user()?.displayName || 'Signed in' }}</strong>
            <span>{{ roleHint }}</span>
          </div>
        </a>
        <button type="button" class="pw-topbar-action" (click)="logout()" aria-label="Sign out" title="Sign out">
          <pw-icon name="lock" />
        </button>
      </div>

      @if (auth.isImpersonating()) {
        <p class="pw-banner" role="status">
          Support impersonation is active. Actions are audited against the impersonated staff account.
        </p>
      }
      @if (attendanceNudge()) {
        <div class="pw-att-nudge" role="status">
          <div class="pw-att-nudge-copy">
            <strong>Mark your attendance</strong>
            <span>You haven’t signed in for today yet. Take a moment to check in.</span>
          </div>
          <div class="pw-att-nudge-actions">
            <button type="button" class="pw-button pw-button-primary pw-button-sm" (click)="goAttendance()">
              Check in now
            </button>
            <button type="button" class="pw-button pw-button-ghost pw-button-sm" (click)="dismissAttendanceNudge()">
              Later
            </button>
          </div>
        </div>
      }
      <router-outlet />
    </pw-frame>
  `,
  styles: [
    `
      .pw-att-nudge {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px 16px;
        margin: 0 0 16px;
        padding: 14px 16px;
        border-radius: 14px;
        border: 1px solid color-mix(in srgb, var(--pw-accent, #0f766e) 28%, var(--pw-border, #e5e7eb));
        background:
          linear-gradient(135deg, color-mix(in srgb, var(--pw-accent, #0f766e) 10%, transparent), transparent 60%),
          var(--pw-surface, #fff);
      }
      .pw-att-nudge-copy {
        display: grid;
        gap: 2px;
        min-width: min(100%, 280px);
      }
      .pw-att-nudge-copy strong {
        font-size: 0.95rem;
        color: var(--pw-ink, #111827);
      }
      .pw-att-nudge-copy span {
        font-size: 0.875rem;
        color: var(--pw-muted, #6b7280);
      }
      .pw-att-nudge-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .pw-topbar-search-wrap {
        position: relative;
        width: min(420px, 100%);
      }
      .pw-search-panel {
        position: absolute;
        top: calc(100% + 6px);
        left: 0;
        right: 0;
        z-index: 40;
        background: var(--pw-surface, #fff);
        border: 1px solid var(--pw-border, #e5e7eb);
        border-radius: 12px;
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.12);
        max-height: 320px;
        overflow: auto;
        padding: 6px;
      }
      .pw-search-hit {
        display: grid;
        gap: 2px;
        width: 100%;
        text-align: left;
        border: 0;
        background: transparent;
        border-radius: 8px;
        padding: 10px 12px;
        cursor: pointer;
        color: inherit;
      }
      .pw-search-hit:hover {
        background: var(--pw-muted-fill, #f3f4f6);
      }
      .pw-search-hit span,
      .pw-search-empty {
        color: var(--pw-secondary, #6b7280);
        font-size: 12px;
      }
      .pw-search-empty {
        margin: 0;
        padding: 12px;
      }
      .pw-topbar-bell {
        position: relative;
        border: 0;
        background: transparent;
        color: inherit;
        cursor: pointer;
        padding: 0;
        display: inline-flex;
      }
      .pw-topbar-dot {
        position: absolute;
        top: -2px;
        right: -2px;
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: #c2410c;
      }
      .pw-topbar-profile {
        display: flex;
        align-items: center;
        gap: 0.85rem;
        min-width: 0;
        color: inherit;
        text-decoration: none;
        border-radius: 999px;
        padding: 2px 4px 2px 0;
        margin: -2px 0;
      }
      .pw-topbar-profile:hover strong {
        color: var(--pw-accent-deep);
      }
      .pw-topbar-profile:focus-visible {
        outline: 2px solid var(--pw-accent);
        outline-offset: 2px;
      }
    `,
  ],
})
export class ShellComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  readonly institution = inject(InstitutionProfileService);
  readonly branches = inject(BranchContextService);
  readonly branding = inject(BrandingService);
  private readonly brandingLoader = inject(TenantBrandingLoader);
  private readonly confirm = inject(ConfirmService);

  readonly searchQuery = signal('');
  readonly searchOpen = signal(false);
  readonly searchHits = signal<SearchHit[]>([]);
  readonly auditPreview = signal<Array<{ id: string; action: string }>>([]);
  readonly attendanceNudge = signal(false);

  private readonly attendanceNudgeKey = () => {
    const userId = this.auth.user()?.id || 'anon';
    const day = new Date().toISOString().slice(0, 10);
    return `pw.attendance.nudge.${userId}.${day}`;
  };

  private studentsCache: Array<{ id: string; admissionNumber: string; firstName: string; lastName: string }> = [];
  private staffCache: Array<{ id: string; displayName: string; email: string }> = [];
  private classesCache: Array<{ id: string; name: string; code?: string }> = [];
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  /** NAV-01: menus from grant catalog + module flags. */
  readonly navItems = computed(() =>
    filterSchoolNav((permission) => this.auth.hasPermission(permission), {
      lms: this.institution.lms(),
      cbt: this.institution.cbt(),
      islamiyyah: this.institution.islamiyyah(),
      financeOps: this.institution.financeOps(),
      campusOps: this.institution.campusOps(),
    }),
  );

  readonly shortNav = computed(() => this.navItems().length <= 2);

  get initials() {
    const name = this.auth.user()?.displayName?.trim() || 'SC';
    const parts = name.split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase();
  }

  get roleHint() {
    if (this.auth.isImpersonating()) {
      return 'Impersonated staff';
    }
    if (this.auth.hasPermission('organization.branches.manage')) {
      return 'Campus admin';
    }
    if (this.auth.hasPermission('students.records.view') || this.auth.hasPermission('academics.classes.view')) {
      return 'School staff';
    }
    return 'Signed in';
  }

  ngOnInit() {
    void this.brandingLoader.refreshFromSession();
    void this.branches.ensureLoaded().then(() => this.checkAttendanceNudge());
    this.warmSearchCaches();
    if (this.auth.hasPermission('settings.values.view') || this.auth.hasPermission('settings.values.update')) {
      this.http.get<Array<{ id: string; action: string }>>(`${API_BASE}/tenant/audit`, { params: { limit: '5' } }).subscribe({
        next: (rows) => this.auditPreview.set(rows),
        error: () => this.auditPreview.set([]),
      });
    }
  }

  goAttendance() {
    this.dismissAttendanceNudge();
    void this.router.navigateByUrl('/attendance');
  }

  dismissAttendanceNudge() {
    this.attendanceNudge.set(false);
    try {
      sessionStorage.setItem(this.attendanceNudgeKey(), 'dismissed');
    } catch {
      /* ignore */
    }
  }

  private checkAttendanceNudge() {
    if (!this.auth.hasPermission('attendance.self.checkin')) {
      return;
    }
    try {
      if (sessionStorage.getItem(this.attendanceNudgeKey()) === 'dismissed') {
        return;
      }
    } catch {
      /* ignore */
    }
    const branchId = this.branches.branchId();
    const params = branchId ? { branchId } : undefined;
    this.http
      .get<Array<{ subjectType: string; subjectId: string; eventType: string; occurredAt: string }>>(
        `${API_BASE}/tenant/attendance/events`,
        { params },
      )
      .subscribe({
        next: (rows) => {
          const me = this.auth.user()?.id;
          if (!me) {
            return;
          }
          const start = new Date();
          start.setHours(0, 0, 0, 0);
          const signedToday = rows.some(
            (row) =>
              row.subjectType === 'staff' &&
              row.subjectId === me &&
              (row.eventType === 'check_in' || row.eventType === 'check_out') &&
              new Date(row.occurredAt) >= start,
          );
          this.attendanceNudge.set(!signedToday);
        },
        error: () => {
          /* silent — nudge is advisory */
        },
      });
  }

  onBranchChange(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    this.branches.setBranchId(value);
  }

  onSearchInput(value: string) {
    this.searchQuery.set(value);
    this.searchOpen.set(true);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchTimer = setTimeout(() => this.runSearch(value), 180);
  }

  goFirstHit() {
    const hit = this.searchHits()[0];
    if (hit) {
      this.openHit(hit);
    }
  }

  openHit(hit: SearchHit) {
    this.searchOpen.set(false);
    this.searchQuery.set('');
    void this.router.navigateByUrl(hit.route);
  }

  openAudit() {
    if (this.auth.hasPermission('settings.values.view') || this.auth.hasPermission('settings.values.update')) {
      void this.router.navigateByUrl('/audit');
    }
  }

  async logout() {
    const ok = await this.confirm.ask({
      title: 'Sign out?',
      message: 'You will need to sign in again to continue working in the school portal.',
      confirmLabel: 'Sign out',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    void this.auth.logout();
  }

  private warmSearchCaches() {
    if (this.auth.hasPermission('students.records.view')) {
      this.http
        .get<Array<{ id: string; admissionNumber: string; firstName: string; lastName: string }>>(
          `${API_BASE}/tenant/students`,
        )
        .subscribe({
          next: (rows) => (this.studentsCache = rows),
          error: () => (this.studentsCache = []),
        });
    }
    if (this.auth.hasPermission('hr.staff.view')) {
      this.http
        .get<Array<{ id: string; displayName: string; email: string }>>(`${API_BASE}/tenant/hr/staff`)
        .subscribe({
          next: (rows) => (this.staffCache = rows),
          error: () => (this.staffCache = []),
        });
    }
    if (this.auth.hasPermission('academics.classes.view') || this.auth.hasPermission('academics.structure.view')) {
      this.http
        .get<Array<{ id: string; name: string; code?: string }>>(`${API_BASE}/tenant/academics/classes`)
        .subscribe({
          next: (rows) => (this.classesCache = rows),
          error: () => (this.classesCache = []),
        });
    }
  }

  private runSearch(raw: string) {
    const q = raw.trim().toLowerCase();
    if (q.length < 2) {
      this.searchHits.set([]);
      return;
    }
    const hits: SearchHit[] = [];
    for (const student of this.studentsCache) {
      const hay = `${student.admissionNumber} ${student.firstName} ${student.lastName}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          kind: 'student',
          id: student.id,
          label: `${student.firstName} ${student.lastName}`,
          detail: `Student · ${student.admissionNumber}`,
          route: '/people',
        });
      }
      if (hits.length >= 8) {
        break;
      }
    }
    if (hits.length < 8) {
      for (const member of this.staffCache) {
        const hay = `${member.displayName} ${member.email}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            kind: 'staff',
            id: member.id,
            label: member.displayName,
            detail: `Staff · ${member.email}`,
            route: '/staff',
          });
        }
        if (hits.length >= 8) {
          break;
        }
      }
    }
    if (hits.length < 8) {
      for (const klass of this.classesCache) {
        const hay = `${klass.name} ${klass.code || ''}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            kind: 'class',
            id: klass.id,
            label: klass.name,
            detail: `Class · ${klass.code || klass.id}`,
            route: '/academics',
          });
        }
        if (hits.length >= 8) {
          break;
        }
      }
    }
    this.searchHits.set(hits);
  }
}
