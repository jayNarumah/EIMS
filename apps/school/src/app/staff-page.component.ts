import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { IconComponent, ModalComponent, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { slugifyCode } from './form-helpers';

interface BranchSummary {
  id: string;
  name: string;
}

interface RoleTemplate {
  id: string;
  code: string;
  name: string;
}

interface StaffMember {
  id: string;
  email: string;
  displayName: string;
  employeeCode: string | null;
  employmentStatus: string;
  homeBranchId: string | null;
}

interface StaffRoleAssignment {
  id: string;
  roleCode: string;
  roleName: string;
  scopeType: string;
  scopeId: string | null;
}

interface StaffReport {
  totalStaff: number;
  roleAssignmentCount: number;
  byEmploymentStatus: Record<string, number>;
  byBranch: Array<{ branchName: string; count: number }>;
}

@Component({
  selector: 'pw-staff-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, IconComponent, ModalComponent],
  template: `
    @if (selectedMember(); as member) {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Staff', action: 'list' },
          { label: member.displayName }
        ]"
        title="Staff details"
        subtitle="Employment profile and scoped role assignments."
        (crumbAction)="clearSelection()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="clearSelection()">
          Back to Staff
        </button>
        @if (auth.hasPermission('hr.roles.assign')) {
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('assign')">
            Assign role
          </button>
        }
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-profile-strip" aria-label="Staff profile">
        <div class="pw-detail-avatar" aria-hidden="true">{{ initials(member) }}</div>
        <div class="pw-profile-meta">
          <strong>{{ member.displayName }}</strong>
          <span>{{ member.email }}</span>
        </div>
        <div class="pw-profile-side">
          <span class="pw-pill" [attr.data-tone]="member.employmentStatus === 'active' ? 'positive' : null">
            {{ member.employmentStatus }}
          </span>
          <div class="pw-profile-class">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="building" /></span>
            <div>
              <span>Home branch</span>
              <strong>{{ member.homeBranchId ? branchLabel(member.homeBranchId) : 'Institution' }}</strong>
            </div>
          </div>
        </div>
      </section>

      <div class="pw-tabs" role="tablist" aria-label="Staff sections">
        <button type="button" class="pw-tab" [class.is-active]="detailTab() === 'overview'" (click)="detailTab.set('overview')">
          Overview
        </button>
        <button
          type="button"
          class="pw-tab"
          [class.is-active]="detailTab() === 'roles'"
          [disabled]="!auth.hasPermission('hr.roles.assign')"
          (click)="openRoles(member.id)"
        >
          Role assignments
        </button>
      </div>

      @if (detailTab() === 'overview') {
        <div class="pw-kv-grid">
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>Employment</h2></header>
            <div class="pw-kv">
              <div class="pw-kv-row"><span>Employee code</span><strong>{{ member.employeeCode || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Status</span><strong>{{ member.employmentStatus }}</strong></div>
              <div class="pw-kv-row">
                <span>Home branch</span>
                <strong>{{ member.homeBranchId ? branchLabel(member.homeBranchId) : 'Institution-wide' }}</strong>
              </div>
            </div>
          </section>
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>Contact</h2></header>
            <div class="pw-kv">
              <div class="pw-kv-row"><span>Display name</span><strong>{{ member.displayName }}</strong></div>
              <div class="pw-kv-row"><span>Email</span><strong>{{ member.email || '—' }}</strong></div>
            </div>
          </section>
        </div>
      }

      @if (detailTab() === 'roles') {
        <section class="pw-table-section">
          <h2>Role assignments</h2>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Scope</th>
                  <th>Branch</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (assignment of assignments(); track assignment.id) {
                  <tr>
                    <td>{{ assignment.roleName }}</td>
                    <td><span class="pw-pill">{{ assignment.scopeType }}</span></td>
                    <td>{{ assignment.scopeId ? branchLabel(assignment.scopeId) : '—' }}</td>
                    <td>
                      <div class="pw-cell-actions">
                        <button type="button" class="pw-button pw-button-secondary" (click)="revoke(assignment.id)">
                          Revoke
                        </button>
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No role assignments.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    } @else {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Staff' }
        ]"
        title="Staff"
        subtitle="Directory, employment profile, and multi-role scoped assignments."
      >
        @if (auth.hasPermission('hr.staff.manage')) {
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('create')">
            + New staff
          </button>
        }
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-metrics" aria-label="Staff summary">
        <article class="pw-metric" data-tone="green">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="people" /></span>
          <span class="pw-metric-label">Total Staff</span>
          <strong class="pw-metric-value">{{ report()?.totalStaff ?? staff().length }}</strong>
          <span class="pw-metric-hint">Directory roll</span>
        </article>
        <article class="pw-metric" data-tone="mint">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="heart" /></span>
          <span class="pw-metric-label">Active</span>
          <strong class="pw-metric-value">{{ activeCount() }}</strong>
          <span class="pw-metric-hint">{{ staff().length - activeCount() }} other status</span>
        </article>
        <article class="pw-metric" data-tone="gold">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="lock" /></span>
          <span class="pw-metric-label">Role Assignments</span>
          <strong class="pw-metric-value">{{ report()?.roleAssignmentCount ?? roles().length }}</strong>
          <span class="pw-metric-hint">{{ roles().length }} role templates</span>
        </article>
        <article class="pw-metric" data-tone="blue">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="search" /></span>
          <span class="pw-metric-label">Matching Filters</span>
          <strong class="pw-metric-value">{{ filteredStaff().length }}</strong>
          <span class="pw-metric-hint">Current search result</span>
        </article>
      </section>

      <div class="pw-filters">
        <label class="pw-search pw-toolbar-grow">
          <pw-icon name="search" />
          <input
            type="search"
            [value]="query()"
            (input)="query.set($any($event.target).value || '')"
            placeholder="Search staff by name, email, or employee code..."
            aria-label="Search staff"
          />
        </label>
        <select class="pw-filter" [value]="branchFilter()" (change)="branchFilter.set($any($event.target).value)">
          <option value="all">All Branches</option>
          <option value="institution">Institution-wide</option>
          @for (branch of branches(); track branch.id) {
            <option [value]="branch.id">{{ branch.name }}</option>
          }
        </select>
        <select class="pw-filter" [value]="statusFilter()" (change)="statusFilter.set($any($event.target).value)">
          <option value="all">All Status</option>
          @for (status of statusOptions(); track status) {
            <option [value]="status">{{ status }}</option>
          }
        </select>
      </div>

      <div class="pw-table-wrap">
        <table class="pw-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Employee Code</th>
              <th>Branch</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (member of filteredStaff(); track member.id) {
              <tr>
                <td>{{ member.displayName }}</td>
                <td>{{ member.email }}</td>
                <td>{{ member.employeeCode || '—' }}</td>
                <td>{{ member.homeBranchId ? branchLabel(member.homeBranchId) : 'Institution' }}</td>
                <td>
                  <span class="pw-pill" [attr.data-tone]="member.employmentStatus === 'active' ? 'positive' : null">
                    {{ member.employmentStatus }}
                  </span>
                </td>
                <td>
                  <button type="button" class="pw-row-menu" (click)="selectStaff(member)" aria-label="Open staff member">
                    ⋯
                  </button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="pw-table-empty">No staff match these filters.</td></tr>
            }
          </tbody>
        </table>
      </div>

      <div class="pw-pagination">
        <span>Showing {{ filteredStaff().length }} of {{ staff().length }} staff</span>
      </div>

      @if (report(); as summary) {
        @if (summary.byBranch.length) {
          <section class="pw-table-section pw-list-panels">
            <h2>Staff by branch</h2>
            <p>{{ summary.roleAssignmentCount }} role assignments across {{ summary.totalStaff }} staff</p>
            <div class="pw-table-wrap">
              <table class="pw-table">
                <thead><tr><th>Branch</th><th>Staff</th></tr></thead>
                <tbody>
                  @for (row of summary.byBranch; track row.branchName) {
                    <tr><td>{{ row.branchName }}</td><td>{{ row.count }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }
      }

      @if (roles().length) {
        <section class="pw-table-section">
          <h2>Role catalogue</h2>
          <p>{{ roles().length }} templates, assignable with branch or institution scope</p>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Role</th><th>Code</th></tr></thead>
              <tbody>
                @for (role of roles(); track role.id) {
                  <tr><td>{{ role.name }}</td><td>{{ role.code }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    }

    <pw-modal
      [open]="modal() === 'create'"
      title="New staff member"
      subtitle="Create an employment profile and optional initial role."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="form" (ngSubmit)="create()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Display name</span>
            <input formControlName="displayName" />
          </label>
          <label class="pw-field">
            <span>Email</span>
            <input type="email" formControlName="email" />
          </label>
          <label class="pw-field">
            <span>Temporary password</span>
            <input type="password" formControlName="password" />
          </label>
          <label class="pw-field">
            <span>Home branch</span>
            <select formControlName="homeBranchId">
              <option value="">Institution-wide</option>
              @for (branch of branches(); track branch.id) {
                <option [value]="branch.id">{{ branch.name }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Initial role</span>
            <select formControlName="roleCode">
              <option value="">None</option>
              @for (role of roles(); track role.id) {
                <option [value]="role.code">{{ role.name }}</option>
              }
            </select>
          </label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="form.invalid || busy()">
            Create staff
          </button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'assign'"
      title="Assign role"
      subtitle="Grant a scoped role without hardcoding role names in the UI."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="assignForm" (ngSubmit)="assign()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Role</span>
            <select formControlName="roleCode">
              @for (role of roles(); track role.id) {
                <option [value]="role.code">{{ role.name }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Scope</span>
            <select formControlName="scopeType">
              <option value="institution">Institution</option>
              <option value="branch">Branch</option>
            </select>
          </label>
          @if (assignForm.controls.scopeType.value === 'branch') {
            <label class="pw-field">
              <span>Branch</span>
              <select formControlName="scopeId">
                <option value="">Select branch</option>
                @for (branch of branches(); track branch.id) {
                  <option [value]="branch.id">{{ branch.name }}</option>
                }
              </select>
            </label>
          }
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="assignForm.invalid || busy()">
            Assign role
          </button>
        </div>
      </form>
    </pw-modal>
  `,
})
export class StaffPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly branches = signal<BranchSummary[]>([]);
  readonly roles = signal<RoleTemplate[]>([]);
  readonly staff = signal<StaffMember[]>([]);
  readonly assignments = signal<StaffRoleAssignment[]>([]);
  readonly selectedStaffId = signal<string | null>(null);
  readonly report = signal<StaffReport | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly modal = signal<'create' | 'assign' | null>(null);
  readonly detailTab = signal<'overview' | 'roles'>('overview');
  readonly query = signal('');
  readonly branchFilter = signal('all');
  readonly statusFilter = signal('all');

  readonly selectedMember = computed(() => {
    const id = this.selectedStaffId();
    return id ? (this.staff().find((member) => member.id === id) ?? null) : null;
  });

  readonly statusOptions = computed(() =>
    Array.from(new Set(this.staff().map((member) => member.employmentStatus))).sort(),
  );

  readonly filteredStaff = computed(() => {
    const q = this.query().trim().toLowerCase();
    const branch = this.branchFilter();
    const status = this.statusFilter();
    return this.staff().filter((member) => {
      if (status !== 'all' && member.employmentStatus !== status) {
        return false;
      }
      if (branch === 'institution' && member.homeBranchId) {
        return false;
      }
      if (branch !== 'all' && branch !== 'institution' && member.homeBranchId !== branch) {
        return false;
      }
      if (!q) {
        return true;
      }
      return `${member.displayName} ${member.email} ${member.employeeCode || ''}`.toLowerCase().includes(q);
    });
  });

  readonly form = this.fb.nonNullable.group({
    displayName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    homeBranchId: [''],
    roleCode: [''],
  });

  readonly assignForm = this.fb.nonNullable.group({
    roleCode: ['branch_admin', Validators.required],
    scopeType: ['institution' as 'institution' | 'branch', Validators.required],
    scopeId: [''],
  });

  ngOnInit() {
    this.reload();
  }

  openModal(kind: 'create' | 'assign') {
    this.error.set('');
    this.modal.set(kind);
  }

  closeModal() {
    this.modal.set(null);
  }

  activeCount() {
    return this.staff().filter((member) => member.employmentStatus === 'active').length;
  }

  initials(member: StaffMember) {
    const parts = member.displayName.trim().split(/\s+/);
    return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  selectStaff(member: StaffMember) {
    this.error.set('');
    this.selectedStaffId.set(member.id);
    this.assignments.set([]);
    this.detailTab.set('overview');
  }

  clearSelection() {
    this.selectedStaffId.set(null);
    this.assignments.set([]);
    this.detailTab.set('overview');
  }

  openRoles(staffId: string) {
    this.detailTab.set('roles');
    this.loadAssignments(staffId);
  }

  branchLabel(branchId: string): string {
    return this.branches().find((b) => b.id === branchId)?.name ?? branchId.slice(0, 8);
  }

  reload() {
    this.error.set('');
    this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
      next: (rows) => this.branches.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load branches'),
    });
    if (this.auth.hasPermission('hr.staff.view')) {
      this.http.get<RoleTemplate[]>(`${API_BASE}/tenant/hr/roles`).subscribe({
        next: (rows) => this.roles.set(rows),
        error: () => undefined,
      });
      this.http.get<StaffMember[]>(`${API_BASE}/tenant/hr/staff`).subscribe({
        next: (rows) => this.staff.set(rows),
        error: (err) => this.error.set(err?.error?.message ?? 'Failed to load staff'),
      });
    }
    if (this.auth.hasPermission('hr.reports.export')) {
      this.http.get<StaffReport>(`${API_BASE}/tenant/hr/reports/staff`).subscribe({
        next: (rows) => this.report.set(rows),
        error: () => undefined,
      });
    }
  }

  create() {
    if (this.form.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.form.getRawValue();
    const roleAssignments =
      raw.roleCode && this.auth.hasPermission('hr.roles.assign')
        ? [
            {
              roleCode: raw.roleCode,
              scopeType: raw.homeBranchId ? ('branch' as const) : ('institution' as const),
              scopeId: raw.homeBranchId || null,
            },
          ]
        : [];
    this.http
      .post(`${API_BASE}/tenant/hr/staff`, {
        displayName: raw.displayName,
        email: raw.email,
        password: raw.password,
        employeeCode: slugifyCode(raw.displayName, 'staff'),
        homeBranchId: raw.homeBranchId || null,
        roleAssignments,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.form.reset({
            displayName: '',
            email: '',
            password: '',
            homeBranchId: '',
            roleCode: '',
          });
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Staff create failed');
        },
      });
  }

  loadAssignments(staffId: string) {
    this.selectedStaffId.set(staffId);
    this.http.get<StaffRoleAssignment[]>(`${API_BASE}/tenant/hr/staff/${staffId}/roles`).subscribe({
      next: (rows) => this.assignments.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load roles'),
    });
  }

  assign() {
    const staffId = this.selectedStaffId();
    if (!staffId || this.assignForm.invalid) {
      return;
    }
    const raw = this.assignForm.getRawValue();
    if (raw.scopeType === 'branch' && !raw.scopeId) {
      this.error.set('Select a branch for branch-scoped assignment');
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/hr/staff/${staffId}/roles`, {
        roleCode: raw.roleCode,
        scopeType: raw.scopeType,
        scopeId: raw.scopeType === 'branch' ? raw.scopeId : null,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.loadAssignments(staffId);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Assign failed');
        },
      });
  }

  revoke(assignmentId: string) {
    const staffId = this.selectedStaffId();
    if (!staffId) {
      return;
    }
    this.busy.set(true);
    this.http.delete(`${API_BASE}/tenant/hr/staff/${staffId}/roles/${assignmentId}`).subscribe({
      next: () => {
        this.busy.set(false);
        this.loadAssignments(staffId);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Revoke failed');
      },
    });
  }
}
