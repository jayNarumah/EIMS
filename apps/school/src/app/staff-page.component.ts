import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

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
  imports: [ReactiveFormsModule, PageHeaderComponent],
  template: `
    <pw-page-header
      brand="People"
      title="Staff"
      subtitle="Directory, employment profile, and multi-role scoped assignments."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    @if (report(); as summary) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Staff report</h2>
        </header>
        <ul class="pw-list">
          <li class="pw-row">
            <div class="pw-row-copy">
              <strong>{{ summary.totalStaff }} staff</strong>
              <span>{{ summary.roleAssignmentCount }} role assignments</span>
            </div>
          </li>
          @for (row of summary.byBranch; track row.branchName) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ row.branchName }}</strong>
                <span>{{ row.count }}</span>
              </div>
            </li>
          }
        </ul>
      </section>
    }

    <div class="pw-columns">
      @if (auth.hasPermission('hr.staff.manage')) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New staff member</h2>
          </header>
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
                <span>Employee code</span>
                <input formControlName="employeeCode" />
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
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || busy()">
              Create staff
            </button>
          </form>
        </section>
      }

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Directory</h2>
          <p>{{ staff().length }}</p>
        </header>
        <ul class="pw-list">
          @for (member of staff(); track member.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ member.displayName }}</strong>
                <span>
                  {{ member.email }}
                  · {{ member.employeeCode || 'No code' }}
                  · {{ member.homeBranchId ? branchLabel(member.homeBranchId) : 'Institution' }}
                </span>
              </div>
              <div class="pw-row-actions">
                <span class="pw-pill">{{ member.employmentStatus }}</span>
                @if (auth.hasPermission('hr.roles.assign')) {
                  <button type="button" class="pw-button pw-button-secondary" (click)="loadAssignments(member.id)">
                    Roles
                  </button>
                }
              </div>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No staff yet</span></div></li>
          }
        </ul>
      </section>

      @if (selectedStaffId()) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>Role assignments</h2>
          </header>
          <ul class="pw-list">
            @for (assignment of assignments(); track assignment.id) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>{{ assignment.roleName }}</strong>
                  <span>{{ assignment.scopeType }}{{ assignment.scopeId ? ' · ' + branchLabel(assignment.scopeId) : '' }}</span>
                </div>
                <button
                  type="button"
                  class="pw-button pw-button-secondary"
                  (click)="revoke(assignment.id)"
                >
                  Revoke
                </button>
              </li>
            } @empty {
              <li class="pw-row"><div class="pw-row-copy"><span>No assignments</span></div></li>
            }
          </ul>
          @if (auth.hasPermission('hr.roles.assign')) {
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
              <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="assignForm.invalid || busy()">
                Assign role
              </button>
            </form>
          }
        </section>
      }
    </div>
  `,
  styles: [
    `
      .pw-row-actions {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        flex-wrap: wrap;
        justify-content: flex-end;
      }
    `,
  ],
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

  readonly form = this.fb.nonNullable.group({
    displayName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    employeeCode: [''],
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
        employeeCode: raw.employeeCode || undefined,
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
            employeeCode: '',
            homeBranchId: '',
            roleCode: '',
          });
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
