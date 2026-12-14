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
  custom?: boolean;
  permissionCodes?: string[];
}

interface PermissionCatalogRow {
  code: string;
  description: string | null;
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

interface HrVacancy {
  id: string;
  branchId: string | null;
  branchName?: string | null;
  title: string;
  description?: string | null;
  status: string;
  applicationCount: number;
  createdAt: string;
}

interface HrApplication {
  id: string;
  vacancyId: string;
  fullName: string;
  email: string;
  phone?: string | null;
  notes?: string | null;
  status: string;
  createdAt: string;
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

      @if (auth.hasPermission('hr.recruitment.view')) {
        <nav class="pw-tabs" aria-label="Staff sections">
          <button type="button" class="pw-tab" [class.is-active]="listSection() === 'directory'" (click)="listSection.set('directory')">
            Directory
          </button>
          <button type="button" class="pw-tab" [class.is-active]="listSection() === 'recruitment'" (click)="openRecruitment()">
            Recruitment
          </button>
        </nav>
      }

      @if (listSection() === 'directory') {
      <section class="pw-kpi-grid" aria-label="Staff summary">
        <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="people" /></span>
            <div class="pw-kpi-copy">
              <span>Total Staff</span>
              <strong>{{ report()?.totalStaff ?? staff().length }}</strong>
              <em>Directory roll</em>
            </div>
          </article>
        <article class="pw-kpi" data-tone="mint">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="heart" /></span>
            <div class="pw-kpi-copy">
              <span>Active</span>
              <strong>{{ activeCount() }}</strong>
              <em>{{ staff().length - activeCount() }} other status</em>
            </div>
          </article>
        <article class="pw-kpi" data-tone="gold">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="lock" /></span>
            <div class="pw-kpi-copy">
              <span>Role Assignments</span>
              <strong>{{ report()?.roleAssignmentCount ?? roles().length }}</strong>
              <em>{{ roles().length }} role templates</em>
            </div>
          </article>
        <article class="pw-kpi" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="search" /></span>
            <div class="pw-kpi-copy">
              <span>Matching Filters</span>
              <strong>{{ filteredStaff().length }}</strong>
              <em>Current search result</em>
            </div>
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

      @if (auth.hasPermission('hr.roles.manage')) {
        <section class="pw-form-panel" aria-label="Create custom role">
          <div class="pw-form-panel-head">
            <div>
              <h2>Custom role</h2>
              <p>AUTH-02 — grant only permissions you already hold. Authorization stays permission-based.</p>
            </div>
          </div>
          <form class="pw-form" [formGroup]="customRoleForm" (ngSubmit)="saveCustomRole()">
            <div class="pw-form-grid">
              <label class="pw-field">
                <span>Name</span>
                <input formControlName="name" placeholder="Branch registrar" />
              </label>
              <label class="pw-field">
                <span>Code</span>
                <input formControlName="code" placeholder="branch_registrar" />
              </label>
            </div>
            <fieldset class="pw-perm-grid">
              <legend>Permissions</legend>
              @for (perm of permissionCatalog(); track perm.code) {
                <label class="pw-check">
                  <input
                    type="checkbox"
                    [checked]="customRolePermissions().includes(perm.code)"
                    (change)="toggleCustomPermission(perm.code, $any($event.target).checked)"
                  />
                  <span>
                    <strong>{{ perm.code }}</strong>
                    @if (perm.description) {
                      <em>{{ perm.description }}</em>
                    }
                  </span>
                </label>
              } @empty {
                <p class="pw-muted">No permissions available to grant.</p>
              }
            </fieldset>
            <div class="pw-form-actions">
              <button
                class="pw-button pw-button-primary"
                type="submit"
                [disabled]="customRoleForm.invalid || !customRolePermissions().length || busy()"
              >
                Create role
              </button>
            </div>
          </form>
        </section>
      }

      @if (roles().length) {
        <section class="pw-table-section">
          <h2>Role catalogue</h2>
          <p>{{ roles().length }} templates, assignable with branch or institution scope</p>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Role</th><th>Code</th><th>Kind</th></tr></thead>
              <tbody>
                @for (role of roles(); track role.id) {
                  <tr>
                    <td>{{ role.name }}</td>
                    <td>{{ role.code }}</td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="role.custom ? 'positive' : null">
                        {{ role.custom ? 'Custom' : 'Built-in' }}
                      </span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
      }

      @if (listSection() === 'recruitment') {
        @if (auth.hasPermission('hr.recruitment.manage')) {
          <section class="pw-form-panel" aria-label="Create vacancy">
            <div class="pw-form-panel-head">
              <div>
                <h2>Post vacancy</h2>
                <p>Open a role for applications at a branch or institution-wide.</p>
              </div>
            </div>
            <form class="pw-form" [formGroup]="vacancyForm" (ngSubmit)="saveVacancy()">
              <div class="pw-form-grid">
                <label class="pw-field pw-span-2">
                  <span>Title</span>
                  <input formControlName="title" />
                </label>
                <label class="pw-field">
                  <span>Branch</span>
                  <select formControlName="branchId">
                    <option value="">Institution-wide</option>
                    @for (branch of branches(); track branch.id) {
                      <option [value]="branch.id">{{ branch.name }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field pw-span-2">
                  <span>Description</span>
                  <textarea formControlName="description" rows="3"></textarea>
                </label>
              </div>
              <div class="pw-form-actions">
                <button class="pw-button pw-button-primary" type="submit" [disabled]="vacancyForm.invalid || busy()">
                  Publish vacancy
                </button>
              </div>
            </form>
          </section>
        }

        <section class="pw-table-section">
          <h2>Open vacancies</h2>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Title</th><th>Branch</th><th>Status</th><th>Applications</th><th></th></tr></thead>
              <tbody>
                @for (vacancy of vacancies(); track vacancy.id) {
                  <tr>
                    <td>{{ vacancy.title }}</td>
                    <td>{{ vacancy.branchName || 'Institution' }}</td>
                    <td><span class="pw-pill">{{ vacancy.status }}</span></td>
                    <td>{{ vacancy.applicationCount }}</td>
                    <td>
                      <button type="button" class="pw-button pw-button-secondary" (click)="selectVacancy(vacancy.id)">
                        View applications
                      </button>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="pw-table-empty">No vacancies yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        @if (selectedVacancyId()) {
          <section class="pw-table-section">
            <header class="pw-table-section-head">
              <div>
                <h2>Applications</h2>
                <p>{{ applications().length }} applicants for this vacancy</p>
              </div>
            </header>
            @if (auth.hasPermission('hr.recruitment.manage')) {
              <section class="pw-form-panel" aria-label="Record application">
                <div class="pw-form-panel-head">
                  <div><h2>Record application</h2><p>Add a candidate received offline or by email.</p></div>
                </div>
                <form class="pw-form" [formGroup]="applicationForm" (ngSubmit)="saveApplication()">
                  <div class="pw-form-grid">
                    <label class="pw-field"><span>Full name</span><input formControlName="fullName" /></label>
                    <label class="pw-field"><span>Email</span><input type="email" formControlName="email" /></label>
                    <label class="pw-field"><span>Phone</span><input formControlName="phone" /></label>
                    <label class="pw-field pw-span-2"><span>Notes</span><textarea formControlName="notes" rows="2"></textarea></label>
                  </div>
                  <div class="pw-form-actions">
                    <button class="pw-button pw-button-primary" type="submit" [disabled]="applicationForm.invalid || busy()">
                      Add application
                    </button>
                  </div>
                </form>
              </section>
            }
            <div class="pw-table-wrap">
              <table class="pw-table">
                <thead><tr><th>Name</th><th>Email</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  @for (app of applications(); track app.id) {
                    <tr>
                      <td>{{ app.fullName }}</td>
                      <td>{{ app.email }}</td>
                      <td><span class="pw-pill" [attr.data-tone]="app.status === 'hired' ? 'positive' : null">{{ app.status }}</span></td>
                      <td>
                        @if (auth.hasPermission('hr.recruitment.manage') && app.status !== 'hired') {
                          <button type="button" class="pw-button pw-button-primary" (click)="openHire(app)">
                            Hire
                          </button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="4" class="pw-table-empty">No applications for this vacancy.</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>

          @if (hireTarget(); as target) {
            <section class="pw-form-panel" aria-label="Hire applicant">
              <div class="pw-form-panel-head">
                <div>
                  <h2>Hire {{ target.fullName }}</h2>
                  <p>Creates a staff account and marks the application hired.</p>
                </div>
                <button type="button" class="pw-button pw-button-secondary" (click)="hireTarget.set(null)">Close</button>
              </div>
              <form class="pw-form" [formGroup]="hireForm" (ngSubmit)="hireApplication()">
                <div class="pw-form-grid">
                  <label class="pw-field">
                    <span>Temporary password</span>
                    <input type="password" formControlName="password" autocomplete="new-password" />
                  </label>
                  <label class="pw-field">
                    <span>Home branch</span>
                    <select formControlName="homeBranchId">
                      <option value="">Use vacancy branch</option>
                      @for (branch of branches(); track branch.id) {
                        <option [value]="branch.id">{{ branch.name }}</option>
                      }
                    </select>
                  </label>
                </div>
                <div class="pw-form-actions">
                  <button class="pw-button pw-button-primary" type="submit" [disabled]="hireForm.invalid || busy()">
                    Confirm hire
                  </button>
                </div>
              </form>
            </section>
          }
        }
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
    .pw-perm-grid {
      border: 0;
      margin: 1rem 0 0;
      padding: 0;
      display: grid;
      gap: 0.55rem;
      max-height: 16rem;
      overflow: auto;
    }
    .pw-perm-grid legend {
      font-weight: 600;
      margin-bottom: 0.35rem;
    }
    .pw-perm-grid .pw-check {
      align-items: flex-start;
    }
    .pw-perm-grid .pw-check span {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
    }
    .pw-perm-grid em {
      font-style: normal;
      color: var(--pw-muted, #667);
      font-size: 0.85em;
    }
    .pw-muted {
      color: var(--pw-muted, #667);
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
  readonly permissionCatalog = signal<PermissionCatalogRow[]>([]);
  readonly customRolePermissions = signal<string[]>([]);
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
  readonly listSection = signal<'directory' | 'recruitment'>('directory');
  readonly vacancies = signal<HrVacancy[]>([]);
  readonly selectedVacancyId = signal<string | null>(null);
  readonly applications = signal<HrApplication[]>([]);
  readonly hireTarget = signal<HrApplication | null>(null);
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

  readonly vacancyForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    branchId: [''],
    description: [''],
  });

  readonly applicationForm = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    phone: [''],
    notes: [''],
  });

  readonly hireForm = this.fb.nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(8)]],
    homeBranchId: [''],
  });

  readonly customRoleForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    code: [
      '',
      [Validators.required, Validators.minLength(2), Validators.pattern(/^[a-z][a-z0-9_]*$/)],
    ],
  });

  ngOnInit() {
    this.customRoleForm.controls.name.valueChanges.subscribe((name) => {
      const codeCtrl = this.customRoleForm.controls.code;
      if (!codeCtrl.dirty) {
        const code = slugifyCode(name).replace(/-/g, '_').replace(/^[^a-z]+/, 'r_');
        codeCtrl.setValue(code, { emitEvent: false });
      }
    });
    this.reload();
  }

  openRecruitment() {
    this.listSection.set('recruitment');
    this.loadVacancies();
  }

  loadVacancies() {
    if (!this.auth.hasPermission('hr.recruitment.view')) {
      return;
    }
    this.http.get<HrVacancy[]>(`${API_BASE}/tenant/hr/vacancies`).subscribe({
      next: (rows) => this.vacancies.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load vacancies'),
    });
  }

  selectVacancy(vacancyId: string) {
    this.selectedVacancyId.set(vacancyId);
    this.hireTarget.set(null);
    this.http
      .get<HrApplication[]>(`${API_BASE}/tenant/hr/vacancies/${vacancyId}/applications`)
      .subscribe({
        next: (rows) => this.applications.set(rows),
        error: (err) => this.error.set(err?.error?.message ?? 'Failed to load applications'),
      });
  }

  saveVacancy() {
    if (this.vacancyForm.invalid) {
      return;
    }
    const raw = this.vacancyForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/hr/vacancies`, {
        title: raw.title.trim(),
        description: raw.description.trim() || undefined,
        branchId: raw.branchId || null,
      })
      .subscribe({
        next: () => {
          this.vacancyForm.reset({ title: '', branchId: '', description: '' });
          this.loadVacancies();
          this.busy.set(false);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Could not create vacancy');
        },
      });
  }

  saveApplication() {
    const vacancyId = this.selectedVacancyId();
    if (!vacancyId || this.applicationForm.invalid) {
      return;
    }
    const raw = this.applicationForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/hr/applications`, {
        vacancyId,
        fullName: raw.fullName.trim(),
        email: raw.email.trim(),
        phone: raw.phone.trim() || undefined,
        notes: raw.notes.trim() || undefined,
      })
      .subscribe({
        next: () => {
          this.applicationForm.reset({ fullName: '', email: '', phone: '', notes: '' });
          this.selectVacancy(vacancyId);
          this.loadVacancies();
          this.busy.set(false);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Could not add application');
        },
      });
  }

  openHire(application: HrApplication) {
    this.hireTarget.set(application);
    this.hireForm.reset({ password: '', homeBranchId: '' });
  }

  hireApplication() {
    const target = this.hireTarget();
    if (!target || this.hireForm.invalid) {
      return;
    }
    const raw = this.hireForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/hr/applications/hire`, {
        applicationId: target.id,
        password: raw.password,
        homeBranchId: raw.homeBranchId || null,
      })
      .subscribe({
        next: () => {
          this.hireTarget.set(null);
          const vacancyId = this.selectedVacancyId();
          if (vacancyId) {
            this.selectVacancy(vacancyId);
          }
          this.loadVacancies();
          this.reload();
          this.busy.set(false);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Hire failed');
        },
      });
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
    if (this.auth.hasPermission('hr.roles.manage')) {
      this.http.get<PermissionCatalogRow[]>(`${API_BASE}/tenant/hr/permissions`).subscribe({
        next: (rows) => this.permissionCatalog.set(rows),
        error: () => undefined,
      });
    }
    if (this.auth.hasPermission('hr.reports.export')) {
      this.http.get<StaffReport>(`${API_BASE}/tenant/hr/reports/staff`).subscribe({
        next: (rows) => this.report.set(rows),
        error: () => undefined,
      });
    }
  }

  toggleCustomPermission(code: string, checked: boolean) {
    const current = this.customRolePermissions();
    if (checked) {
      if (!current.includes(code)) {
        this.customRolePermissions.set([...current, code]);
      }
      return;
    }
    this.customRolePermissions.set(current.filter((item) => item !== code));
  }

  saveCustomRole() {
    if (this.customRoleForm.invalid || !this.customRolePermissions().length) {
      return;
    }
    const raw = this.customRoleForm.getRawValue();
    this.busy.set(true);
    this.http
      .post<RoleTemplate>(`${API_BASE}/tenant/hr/roles`, {
        name: raw.name.trim(),
        code: raw.code.trim(),
        permissionCodes: this.customRolePermissions(),
      })
      .subscribe({
        next: (role) => {
          this.roles.set([...this.roles().filter((row) => row.id !== role.id), role]);
          this.customRoleForm.reset({ name: '', code: '' });
          this.customRoleForm.controls.code.markAsPristine();
          this.customRolePermissions.set([]);
          this.busy.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Failed to create custom role');
          this.busy.set(false);
        },
      });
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
