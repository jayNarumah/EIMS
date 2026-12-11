import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FrameComponent, IconComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';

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
  imports: [RouterOutlet, RouterLink, RouterLinkActive, FrameComponent, IconComponent],
  template: `
    <pw-frame product="Plentywise" workspace="Campus" [short]="shortNav()">
      <nav pwNav aria-label="Primary">
        <a
          routerLink="/"
          routerLinkActive="is-active"
          [routerLinkActiveOptions]="{ exact: true }"
          class="pw-nav-item"
          data-tooltip="Dashboard"
        >
          <pw-icon name="home" />
          <span>Dashboard</span>
        </a>
        @if (auth.hasPermission('students.records.view') || auth.hasPermission('students.admissions.view')) {
          <a routerLink="/people" routerLinkActive="is-active" class="pw-nav-item" data-tooltip="Students">
            <pw-icon name="people" />
            <span>Students</span>
          </a>
        }
        @if (auth.hasPermission('hr.staff.view')) {
          <a routerLink="/staff" routerLinkActive="is-active" class="pw-nav-item" data-tooltip="Staff">
            <pw-icon name="heart" />
            <span>Staff</span>
          </a>
        }
        @if (auth.hasPermission('academics.structure.view') || auth.hasPermission('academics.classes.view')) {
          <a routerLink="/academics" routerLinkActive="is-active" class="pw-nav-item" data-tooltip="Academics">
            <pw-icon name="book" />
            <span>Academics</span>
          </a>
        }
        @if (
          auth.hasPermission('exams.papers.view') ||
          auth.hasPermission('exams.results.view') ||
          auth.hasPermission('exams.results.manage') ||
          auth.hasPermission('lms.courses.view') ||
          auth.hasPermission('islamiyyah.records.view') ||
          auth.hasPermission('cbt.sessions.view') ||
          auth.hasPermission('cbt.sessions.manage') ||
          auth.hasPermission('cbt.attempt.take') ||
          auth.hasPermission('comms.send') ||
          auth.hasPermission('offline.sync')
        ) {
          <a routerLink="/learning" routerLinkActive="is-active" class="pw-nav-item" data-tooltip="Learning">
            <pw-icon name="monitor" />
            <span>Learning</span>
          </a>
        }
        @if (
          auth.hasPermission('attendance.records.view') ||
          auth.hasPermission('attendance.students.record') ||
          auth.hasPermission('fees.invoices.view') ||
          auth.hasPermission('fees.structures.view') ||
          auth.hasPermission('fees.checkout.initiate') ||
          auth.hasPermission('fees.payments.record') ||
          auth.hasPermission('expenses.claims.view') ||
          auth.hasPermission('accounting.journals.view') ||
          auth.hasPermission('payroll.runs.view') ||
          auth.hasPermission('payroll.payouts.execute') ||
          auth.hasPermission('ops.inventory.view')
        ) {
          <a routerLink="/operations" routerLinkActive="is-active" class="pw-nav-item" data-tooltip="Operations">
            <pw-icon name="card" />
            <span>Operations</span>
          </a>
        }
        @if (auth.hasPermission('reports.catalog.view') || auth.hasPermission('reports.run')) {
          <a routerLink="/reports" routerLinkActive="is-active" class="pw-nav-item" data-tooltip="Reports">
            <pw-icon name="chart" />
            <span>Reports</span>
          </a>
        }
        @if (auth.hasPermission('organization.branches.view')) {
          <a routerLink="/branches" routerLinkActive="is-active" class="pw-nav-item" data-tooltip="Branches">
            <pw-icon name="building" />
            <span>Branches</span>
          </a>
        }
        @if (auth.hasPermission('settings.values.view')) {
          <a routerLink="/audit" routerLinkActive="is-active" class="pw-nav-item" data-tooltip="Audit">
            <pw-icon name="chart" />
            <span>Audit</span>
          </a>
          <a routerLink="/settings" routerLinkActive="is-active" class="pw-nav-item" data-tooltip="Settings">
            <pw-icon name="card" />
            <span>Settings</span>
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
        <span class="pw-topbar-avatar" aria-hidden="true">{{ initials }}</span>
        <div class="pw-topbar-meta">
          <strong>{{ auth.user()?.displayName || 'Signed in' }}</strong>
          <span>{{ roleHint }}</span>
        </div>
        <button type="button" class="pw-topbar-action" (click)="logout()" aria-label="Sign out" title="Sign out">
          <pw-icon name="lock" />
        </button>
      </div>

      @if (auth.isImpersonating()) {
        <p class="pw-banner" role="status">
          Support impersonation is active. Actions are audited against the impersonated staff account.
        </p>
      }
      <router-outlet />
    </pw-frame>
  `,
  styles: [
    `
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
    `,
  ],
})
export class ShellComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  readonly branches = inject(BranchContextService);

  readonly searchQuery = signal('');
  readonly searchOpen = signal(false);
  readonly searchHits = signal<SearchHit[]>([]);
  readonly auditPreview = signal<Array<{ id: string; action: string }>>([]);

  private studentsCache: Array<{ id: string; admissionNumber: string; firstName: string; lastName: string }> = [];
  private staffCache: Array<{ id: string; displayName: string; email: string }> = [];
  private classesCache: Array<{ id: string; name: string; code?: string }> = [];
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  readonly navCount = computed(() => {
    let count = 1; // Dashboard
    if (this.auth.hasPermission('students.records.view') || this.auth.hasPermission('students.admissions.view')) count += 1;
    if (this.auth.hasPermission('hr.staff.view')) count += 1;
    if (this.auth.hasPermission('academics.structure.view') || this.auth.hasPermission('academics.classes.view')) count += 1;
    if (
      this.auth.hasPermission('exams.papers.view') ||
      this.auth.hasPermission('exams.results.view') ||
      this.auth.hasPermission('exams.results.manage') ||
      this.auth.hasPermission('lms.courses.view') ||
      this.auth.hasPermission('islamiyyah.records.view') ||
      this.auth.hasPermission('cbt.sessions.view') ||
      this.auth.hasPermission('cbt.sessions.manage') ||
      this.auth.hasPermission('cbt.attempt.take') ||
      this.auth.hasPermission('comms.send') ||
      this.auth.hasPermission('offline.sync')
    ) {
      count += 1;
    }
    if (
      this.auth.hasPermission('attendance.records.view') ||
      this.auth.hasPermission('attendance.students.record') ||
      this.auth.hasPermission('fees.invoices.view') ||
      this.auth.hasPermission('fees.structures.view') ||
      this.auth.hasPermission('fees.checkout.initiate') ||
      this.auth.hasPermission('fees.payments.record') ||
      this.auth.hasPermission('expenses.claims.view') ||
      this.auth.hasPermission('accounting.journals.view') ||
      this.auth.hasPermission('payroll.runs.view') ||
      this.auth.hasPermission('payroll.payouts.execute') ||
      this.auth.hasPermission('ops.inventory.view')
    ) {
      count += 1;
    }
    if (this.auth.hasPermission('reports.catalog.view') || this.auth.hasPermission('reports.run')) count += 1;
    if (this.auth.hasPermission('organization.branches.view')) count += 1;
    if (this.auth.hasPermission('settings.values.view')) count += 2; // audit + settings
    return count;
  });

  readonly shortNav = computed(() => this.navCount() <= 2);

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
    void this.branches.ensureLoaded();
    this.warmSearchCaches();
    if (this.auth.hasPermission('settings.values.view')) {
      this.http.get<Array<{ id: string; action: string }>>(`${API_BASE}/tenant/audit`, { params: { limit: '5' } }).subscribe({
        next: (rows) => this.auditPreview.set(rows),
        error: () => this.auditPreview.set([]),
      });
    }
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
    if (this.auth.hasPermission('settings.values.view')) {
      void this.router.navigateByUrl('/audit');
    }
  }

  logout() {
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
