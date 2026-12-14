import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ConfirmService, IconComponent, PageHeaderComponent } from '@plentywise/ui';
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
  phone?: string | null;
  hireDate?: string | null;
  dateOfBirth?: string | null;
  gender?: string;
  staffCategory?: string;
  jobTitle?: string | null;
  hasDisability?: boolean;
  disabilityCategory?: string | null;
  disabilityNotes?: string | null;
}

const GENDER_OPTIONS = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
  { value: 'unspecified', label: 'Prefer not to say' },
] as const;

const STAFF_CATEGORY_OPTIONS = [
  { value: 'teaching', label: 'Teaching' },
  { value: 'non_teaching', label: 'Non-teaching' },
] as const;

const DISABILITY_OPTIONS = [
  { value: 'visual', label: 'Visual' },
  { value: 'hearing', label: 'Hearing' },
  { value: 'physical', label: 'Physical / mobility' },
  { value: 'intellectual', label: 'Intellectual' },
  { value: 'speech', label: 'Speech' },
  { value: 'multiple', label: 'Multiple' },
  { value: 'other', label: 'Other' },
  { value: 'unspecified', label: 'Not specified' },
] as const;

/** A recorded disability must carry a category. */
const disabilityCategoryRequired: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const hasDisability = group.get('hasDisability')?.value === true;
  const category = group.get('disabilityCategory')?.value;
  return hasDisability && !category ? { disabilityCategoryRequired: true } : null;
};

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
  imports: [ReactiveFormsModule, PageHeaderComponent, IconComponent],
  template: `
    @if (!modal() && selectedMember(); as member) {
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
        @if (auth.hasPermission('hr.staff.manage')) {
          <button type="button" class="pw-button pw-button-secondary" (click)="openEdit(member)">
            Edit staff
          </button>
        }
        @if (auth.hasPermission('hr.exit.manage') && member.employmentStatus !== 'terminated') {
          <button type="button" class="pw-button pw-button-secondary" (click)="openExit(member)">
            Offboard
          </button>
        }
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
              <div class="pw-kv-row"><span>Category</span><strong>{{ categoryLabel(member.staffCategory) }}</strong></div>
              <div class="pw-kv-row"><span>Job title</span><strong>{{ member.jobTitle || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Hire date</span><strong>{{ formatDateOnly(member.hireDate) }}</strong></div>
              <div class="pw-kv-row">
                <span>Home branch</span>
                <strong>{{ member.homeBranchId ? branchLabel(member.homeBranchId) : 'Institution-wide' }}</strong>
              </div>
            </div>
          </section>
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>Personal and contact</h2></header>
            <div class="pw-kv">
              <div class="pw-kv-row"><span>Display name</span><strong>{{ member.displayName }}</strong></div>
              <div class="pw-kv-row"><span>Email</span><strong>{{ member.email || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Phone</span><strong>{{ member.phone || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Date of birth</span><strong>{{ formatDateOnly(member.dateOfBirth) }}</strong></div>
              <div class="pw-kv-row"><span>Gender</span><strong>{{ genderLabel(member.gender) }}</strong></div>
            </div>
          </section>
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>Disability</h2></header>
            <div class="pw-kv">
              <div class="pw-kv-row">
                <span>Has disability</span>
                <strong>{{ member.hasDisability ? 'Yes' : 'No' }}</strong>
              </div>
              @if (member.hasDisability) {
                <div class="pw-kv-row">
                  <span>Category</span>
                  <strong>{{ disabilityLabel(member.disabilityCategory) }}</strong>
                </div>
                <div class="pw-kv-row"><span>Notes</span><strong>{{ member.disabilityNotes || '—' }}</strong></div>
              }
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
    } @else if (!modal()) {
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
    } @else if (modal() === 'create' || modal() === 'edit') {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Staff', action: 'list' },
          { label: modal() === 'edit' ? 'Edit staff' : 'New staff' }
        ]"
        [title]="modal() === 'edit' ? 'Edit staff member' : 'New staff member'"
        [subtitle]="
          modal() === 'edit'
            ? 'Update the employment profile. Login and roles are managed separately.'
            : 'Create an employment profile, sign-in account and optional initial role.'
        "
        (crumbAction)="closeModal()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-form-panel" aria-label="Staff form">
        <form class="pw-form" [formGroup]="form" (ngSubmit)="save()">
          <fieldset class="pw-form-section">
            <legend>Personal</legend>
            <div class="pw-form-grid">
              <label class="pw-field pw-span-2">
                <span>Display name</span>
                <input formControlName="displayName" autocomplete="off" />
              </label>
              <label class="pw-field">
                <span>Date of birth</span>
                <input type="date" formControlName="dateOfBirth" [max]="today" />
              </label>
              <label class="pw-field">
                <span>Gender</span>
                <select formControlName="gender">
                  @for (opt of genderOptions; track opt.value) {
                    <option [value]="opt.value">{{ opt.label }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Phone</span>
                <input type="tel" formControlName="phone" autocomplete="off" />
              </label>
              @if (modal() === 'create') {
                <label class="pw-field">
                  <span>Email</span>
                  <input type="email" formControlName="email" autocomplete="off" />
                </label>
              }
            </div>
          </fieldset>

          <fieldset class="pw-form-section">
            <legend>Role and employment</legend>
            <div class="pw-form-grid">
              <label class="pw-field">
                <span>Staff category</span>
                <select formControlName="staffCategory">
                  @for (opt of categoryOptions; track opt.value) {
                    <option [value]="opt.value">{{ opt.label }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Job title</span>
                <input formControlName="jobTitle" autocomplete="off" />
              </label>
              <label class="pw-field">
                <span>Hire date</span>
                <input type="date" formControlName="hireDate" />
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
              @if (modal() === 'create') {
                <label class="pw-field">
                  <span>Initial role</span>
                  <select formControlName="roleCode">
                    <option value="">None</option>
                    @for (role of roles(); track role.id) {
                      <option [value]="role.code">{{ role.name }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field">
                  <span>Temporary password</span>
                  <input type="password" formControlName="password" autocomplete="new-password" />
                </label>
              }
            </div>
          </fieldset>

          <fieldset class="pw-form-section">
            <legend>Disability</legend>
            <label class="pw-check">
              <input type="checkbox" formControlName="hasDisability" />
              <span>This staff member has a disability</span>
            </label>
            @if (form.controls.hasDisability.value) {
              <div class="pw-form-grid">
                <label class="pw-field">
                  <span>Category</span>
                  <select formControlName="disabilityCategory">
                    <option value="">Select category</option>
                    @for (opt of disabilityOptions; track opt.value) {
                      <option [value]="opt.value">{{ opt.label }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field pw-span-2">
                  <span>Notes</span>
                  <textarea rows="2" formControlName="disabilityNotes" placeholder="Workplace adjustments or support needs"></textarea>
                </label>
              </div>
            }
          </fieldset>

          <div class="pw-form-actions">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="form.invalid || busy()">
              {{ modal() === 'edit' ? 'Save changes' : 'Create staff' }}
            </button>
          </div>
        </form>
      </section>
    } @else if (modal() === 'assign') {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Staff', action: 'list' },
          { label: 'Assign role' }
        ]"
        title="Assign role"
        subtitle="Grant a scoped role without hardcoding role names in the UI."
        (crumbAction)="closeModal()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
      </pw-page-header>

      <section class="pw-form-panel" aria-label="Assign role form">
        <form class="pw-form" [formGroup]="assignForm" (ngSubmit)="assign()">
          <fieldset class="pw-form-section">
            <legend>Assignment</legend>
            <div class="pw-form-grid">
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
          </fieldset>
          <div class="pw-form-actions">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="assignForm.invalid || busy()">
              Assign role
            </button>
          </div>
        </form>
      </section>
    } @else if (modal() === 'exit') {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Staff', action: 'list' },
          { label: 'Offboard' }
        ]"
        title="Offboard staff"
        subtitle="Revokes access and keeps the employment history."
        (crumbAction)="closeModal()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
      </pw-page-header>

      <section class="pw-form-panel" aria-label="Offboard form">
        <form class="pw-form" [formGroup]="exitForm" (ngSubmit)="submitExit()">
          <fieldset class="pw-form-section">
            <legend>Exit</legend>
            <div class="pw-form-grid">
              <label class="pw-field pw-span-2"><span>Reason</span><textarea rows="3" formControlName="reason"></textarea></label>
            </div>
          </fieldset>
          <div class="pw-form-actions">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="exitForm.invalid || busy()">
              Confirm offboard
            </button>
          </div>
        </form>
      </section>
    }
  `,
  styles: `
    .pw-check {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 14px;
      color: var(--pw-label);
      cursor: pointer;
    }
    .pw-check input {
      width: 16px;
      height: 16px;
      accent-color: var(--pw-accent);
    }
  `,
})
export class StaffPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);

  readonly branches = signal<BranchSummary[]>([]);
  readonly roles = signal<RoleTemplate[]>([]);
  readonly staff = signal<StaffMember[]>([]);
  readonly assignments = signal<StaffRoleAssignment[]>([]);
  readonly selectedStaffId = signal<string | null>(null);
  readonly report = signal<StaffReport | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly modal = signal<'create' | 'edit' | 'assign' | 'exit' | null>(null);
  readonly editingStaffId = signal<string | null>(null);
  readonly genderOptions = GENDER_OPTIONS;
  readonly categoryOptions = STAFF_CATEGORY_OPTIONS;
  readonly disabilityOptions = DISABILITY_OPTIONS;
  readonly today = new Date().toISOString().slice(0, 10);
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

  private static formDefaults() {
    return {
      displayName: '',
      email: '',
      password: '',
      homeBranchId: '',
      roleCode: '',
      phone: '',
      hireDate: '',
      dateOfBirth: '',
      gender: 'unspecified',
      staffCategory: 'teaching',
      jobTitle: '',
      hasDisability: false,
      disabilityCategory: '',
      disabilityNotes: '',
    };
  }

  readonly form = this.fb.nonNullable.group(
    {
      displayName: ['', [Validators.required, Validators.minLength(2)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      homeBranchId: [''],
      roleCode: [''],
      phone: [''],
      hireDate: [''],
      dateOfBirth: [''],
      gender: ['unspecified'],
      staffCategory: ['teaching'],
      jobTitle: [''],
      hasDisability: [false],
      disabilityCategory: [''],
      disabilityNotes: [''],
    },
    { validators: disabilityCategoryRequired },
  );

  readonly assignForm = this.fb.nonNullable.group({
    roleCode: ['branch_admin', Validators.required],
    scopeType: ['institution' as 'institution' | 'branch', Validators.required],
    scopeId: [''],
  });

  readonly exitForm = this.fb.nonNullable.group({
    reason: ['', [Validators.required, Validators.minLength(2)]],
  });

  ngOnInit() {
    this.reload();
  }

  openModal(kind: 'create' | 'assign') {
    this.error.set('');
    if (kind === 'create') {
      this.editingStaffId.set(null);
      this.setAccountValidators(true);
      this.form.reset(StaffPageComponent.formDefaults());
    }
    this.modal.set(kind);
  }

  openExit(member: StaffMember) {
    this.error.set('');
    this.selectedStaffId.set(member.id);
    this.exitForm.reset({ reason: '' });
    this.modal.set('exit');
  }

  openEdit(member: StaffMember) {
    this.error.set('');
    this.editingStaffId.set(member.id);
    this.setAccountValidators(false);
    this.form.reset({
      ...StaffPageComponent.formDefaults(),
      displayName: member.displayName,
      homeBranchId: member.homeBranchId ?? '',
      phone: member.phone ?? '',
      hireDate: member.hireDate ? member.hireDate.slice(0, 10) : '',
      dateOfBirth: member.dateOfBirth ? member.dateOfBirth.slice(0, 10) : '',
      gender: member.gender || 'unspecified',
      staffCategory: member.staffCategory || 'teaching',
      jobTitle: member.jobTitle ?? '',
      hasDisability: Boolean(member.hasDisability),
      disabilityCategory: member.disabilityCategory ?? '',
      disabilityNotes: member.disabilityNotes ?? '',
    });
    this.modal.set('edit');
  }

  closeModal() {
    this.modal.set(null);
    this.editingStaffId.set(null);
  }

  /** Email and password only apply when creating a sign-in account. */
  private setAccountValidators(creating: boolean) {
    const { email, password } = this.form.controls;
    if (creating) {
      email.setValidators([Validators.required, Validators.email]);
      password.setValidators([Validators.required, Validators.minLength(8)]);
    } else {
      email.clearValidators();
      password.clearValidators();
    }
    email.updateValueAndValidity({ emitEvent: false });
    password.updateValueAndValidity({ emitEvent: false });
  }

  genderLabel(gender?: string | null) {
    if (!gender || gender === 'unspecified') {
      return '—';
    }
    return gender.charAt(0).toUpperCase() + gender.slice(1);
  }

  categoryLabel(category?: string | null) {
    return this.categoryOptions.find((opt) => opt.value === category)?.label ?? '—';
  }

  disabilityLabel(category?: string | null) {
    if (!category) {
      return '—';
    }
    return this.disabilityOptions.find((opt) => opt.value === category)?.label ?? category;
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
    return this.branches().find((b) => b.id === branchId)?.name ?? 'Unknown';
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

  save() {
    if (this.form.invalid) {
      return;
    }
    const editingId = this.editingStaffId();
    const raw = this.form.getRawValue();
    const hasDisability = raw.hasDisability;
    const disabilityCategory = hasDisability ? raw.disabilityCategory : null;
    const disabilityNotes = hasDisability ? raw.disabilityNotes.trim() || null : null;
    this.busy.set(true);

    if (editingId) {
      this.http
        .put(`${API_BASE}/tenant/hr/staff/${editingId}`, {
          displayName: raw.displayName.trim(),
          phone: raw.phone.trim() || null,
          hireDate: raw.hireDate || null,
          dateOfBirth: raw.dateOfBirth || null,
          gender: raw.gender,
          staffCategory: raw.staffCategory,
          jobTitle: raw.jobTitle.trim() || null,
          homeBranchId: raw.homeBranchId || null,
          hasDisability,
          disabilityCategory,
          disabilityNotes,
        })
        .subscribe({
          next: () => {
            this.busy.set(false);
            this.closeModal();
            this.reload();
          },
          error: (err) => {
            this.busy.set(false);
            this.error.set(err?.error?.message ?? 'Staff update failed');
          },
        });
      return;
    }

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
        displayName: raw.displayName.trim(),
        email: raw.email.trim(),
        password: raw.password,
        employeeCode: slugifyCode(raw.displayName, 'staff'),
        phone: raw.phone.trim() || undefined,
        hireDate: raw.hireDate || undefined,
        dateOfBirth: raw.dateOfBirth || null,
        gender: raw.gender,
        staffCategory: raw.staffCategory,
        jobTitle: raw.jobTitle.trim() || null,
        homeBranchId: raw.homeBranchId || null,
        hasDisability,
        disabilityCategory,
        disabilityNotes,
        roleAssignments,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.form.reset(StaffPageComponent.formDefaults());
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

  async submitExit() {
    const staffId = this.selectedStaffId();
    if (!staffId || this.exitForm.invalid) {
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Offboard staff member?',
      message: 'This ends their employment access, revokes sessions, and closes active role assignments.',
      confirmLabel: 'Confirm offboard',
      tone: 'danger',
    });
    if (!ok) {
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/hr/staff/${staffId}/exit`, this.exitForm.getRawValue())
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Offboard failed');
        },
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

  async revoke(assignmentId: string) {
    const staffId = this.selectedStaffId();
    if (!staffId) {
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Revoke role?',
      message: 'This staff member will lose the permissions from this role assignment immediately.',
      confirmLabel: 'Revoke role',
      tone: 'danger',
    });
    if (!ok) {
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
