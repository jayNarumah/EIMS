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
import {
  IconComponent,
  NIGERIA_STATES,
  PageHeaderComponent,
  nigeriaLgaOptions,
  nigeriaStateName,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { InstitutionProfileService } from './institution-profile.service';
import { BranchContextService } from './branch-context.service';
import { PROGRAMME_OPTIONS } from './form-helpers';

interface BranchSummary {
  id: string;
  name: string;
}

interface ClassSummary {
  id: string;
  name: string;
  branchId: string;
}

interface AdmissionSummary {
  id: string;
  applicationNumber: string;
  firstName: string;
  lastName: string;
  status: string;
  branchId: string;
  guardianName: string | null;
}

interface FamilyAdmissionRow {
  id: string;
  branchId: string;
  applicantFirstName: string;
  applicantLastName: string;
  guardianName: string;
  guardianEmail: string;
  status: string;
  createdAt: string;
}

interface StudentSummary {
  id: string;
  admissionNumber: string;
  firstName: string;
  lastName: string;
  otherNames?: string | null;
  dateOfBirth?: string | null;
  gender?: string;
  status: string;
  homeBranchId: string;
  className?: string | null;
  classId?: string | null;
  nationality?: string | null;
  stateOfOriginCode?: string | null;
  lgaOfOrigin?: string | null;
  addressLine?: string | null;
  religion?: string | null;
  bloodGroup?: string | null;
  hasDisability?: boolean;
  disabilityCategory?: string | null;
  disabilityNotes?: string | null;
}

interface StudentGuardian {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  relationship: string;
  isPrimary: boolean;
  addressLine?: string | null;
}

interface StudentDetail extends StudentSummary {
  currentClass: { id: string; name: string; code: string } | null;
  guardians: StudentGuardian[];
}

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

const GENDER_OPTIONS = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
  { value: 'unspecified', label: 'Prefer not to say' },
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

const RELATIONSHIP_OPTIONS = [
  { value: 'father', label: 'Father' },
  { value: 'mother', label: 'Mother' },
  { value: 'guardian', label: 'Guardian' },
  { value: 'grandparent', label: 'Grandparent' },
  { value: 'sibling', label: 'Sibling' },
  { value: 'uncle', label: 'Uncle' },
  { value: 'aunt', label: 'Aunt' },
  { value: 'other', label: 'Other' },
] as const;

/** A recorded disability must carry a category. */
const disabilityCategoryRequired: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const hasDisability = group.get('hasDisability')?.value === true;
  const category = group.get('disabilityCategory')?.value;
  return hasDisability && !category ? { disabilityCategoryRequired: true } : null;
};

interface StudentReport {
  totalStudents: number;
  openAdmissions: number;
  byStatus: Record<string, number>;
  byBranch: Array<{ branchName: string; count: number }>;
}

interface EnrollmentRow {
  id: string;
  classId: string;
  className: string;
  classCode: string;
  sessionName: string;
  branchName: string;
  status: string;
  programmeCode: string | null;
  enrolledAt: string;
}

interface StudentAttendanceRow {
  id: string;
  eventType: string;
  occurredAt: string;
  withinGeofence: boolean | null;
}

interface StudentExamRow {
  id: string;
  paperTitle: string;
  scoreMarks: number;
  totalMarks: number;
  locked: boolean;
  gradedAt: string;
}

@Component({
  selector: 'pw-people-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, IconComponent],
  template: `
    @if (!modal() && selected(); as student) {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Students', action: 'list' },
          { label: student.firstName + ' ' + student.lastName }
        ]"
        title="Student details"
        subtitle="Profile, academics, attendance, and examinations for this learner."
        (crumbAction)="clearSelection()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="clearSelection()">
          Back to Students
        </button>
        @if (auth.hasPermission('students.records.manage')) {
          <button type="button" class="pw-button pw-button-primary" (click)="openEditStudent(student)">
            Edit student
          </button>
        }
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-profile-strip" aria-label="Student profile">
        <div class="pw-detail-avatar" aria-hidden="true">{{ studentInitials(student) }}</div>
        <div class="pw-profile-meta">
          <strong>{{ student.firstName }} {{ student.lastName }}</strong>
          <span>Adm. No: {{ student.admissionNumber }}</span>
        </div>
        <div class="pw-profile-side">
          <span class="pw-pill" [attr.data-tone]="student.status === 'active' ? 'positive' : null">
            {{ student.status }}
          </span>
          <div class="pw-profile-class">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="book" /></span>
            <div>
              <span>Class</span>
              <strong>{{ detail()?.currentClass?.name || student.className || '—' }}</strong>
            </div>
          </div>
        </div>
      </section>

      <div class="pw-tabs" role="tablist" aria-label="Student sections">
        <button type="button" class="pw-tab" [class.is-active]="detailTab() === 'overview'" (click)="detailTab.set('overview')">
          Overview
        </button>
        <button type="button" class="pw-tab" [class.is-active]="detailTab() === 'academics'" (click)="openDetailTab('academics', student)">
          Academics
        </button>
        <button
          type="button"
          class="pw-tab"
          [class.is-active]="detailTab() === 'attendance'"
          [disabled]="!auth.hasPermission('attendance.records.view')"
          (click)="openDetailTab('attendance', student)"
        >
          Attendance
        </button>
        <button type="button" class="pw-tab" [class.is-active]="detailTab() === 'exams'" (click)="openDetailTab('exams', student)">
          Examinations
        </button>
      </div>

      @if (detailTab() === 'overview') {
        <div class="pw-kv-grid">
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>Personal Information</h2></header>
            <div class="pw-kv">
              <div class="pw-kv-row"><span>Date of Birth</span><strong>{{ formatDateOnly(student.dateOfBirth) }}</strong></div>
              <div class="pw-kv-row"><span>Gender</span><strong>{{ genderLabel(student.gender) }}</strong></div>
              <div class="pw-kv-row"><span>Other Names</span><strong>{{ student.otherNames || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Nationality</span><strong>{{ student.nationality || '—' }}</strong></div>
              <div class="pw-kv-row"><span>State of Origin</span><strong>{{ stateLabel(student.stateOfOriginCode) }}</strong></div>
              <div class="pw-kv-row"><span>LGA of Origin</span><strong>{{ student.lgaOfOrigin || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Address</span><strong>{{ student.addressLine || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Religion</span><strong>{{ student.religion || '—' }}</strong></div>
              <div class="pw-kv-row"><span>Blood Group</span><strong>{{ student.bloodGroup || '—' }}</strong></div>
            </div>
          </section>
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>Disability</h2></header>
            <div class="pw-kv">
              <div class="pw-kv-row">
                <span>Has disability</span>
                <strong>{{ student.hasDisability ? 'Yes' : 'No' }}</strong>
              </div>
              @if (student.hasDisability) {
                <div class="pw-kv-row">
                  <span>Category</span>
                  <strong>{{ disabilityLabel(student.disabilityCategory) }}</strong>
                </div>
                <div class="pw-kv-row"><span>Notes</span><strong>{{ student.disabilityNotes || '—' }}</strong></div>
              }
            </div>
          </section>
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>Guardian Information</h2></header>
            @if (primaryGuardian(); as guardian) {
              <div class="pw-kv">
                <div class="pw-kv-row"><span>Full Name</span><strong>{{ guardian.fullName }}</strong></div>
                <div class="pw-kv-row"><span>Relationship</span><strong>{{ relationshipLabel(guardian.relationship) }}</strong></div>
                <div class="pw-kv-row"><span>Phone</span><strong>{{ guardian.phone || '—' }}</strong></div>
                <div class="pw-kv-row"><span>Email</span><strong>{{ guardian.email || '—' }}</strong></div>
                <div class="pw-kv-row"><span>Address</span><strong>{{ guardian.addressLine || '—' }}</strong></div>
              </div>
            } @else {
              <p class="pw-hint">No guardian linked to this student.</p>
            }
          </section>
        </div>
      }

      @if (detailTab() === 'academics') {
        <section class="pw-table-section">
          <h2>Enrolments</h2>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Session</th>
                  <th>Branch</th>
                  <th>Programme</th>
                  <th>Enrolled</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                @for (row of enrollments(); track row.id) {
                  <tr>
                    <td>
                      <div class="pw-cell-stack">
                        <strong>{{ row.className }}</strong>
                        <span>{{ row.classCode }}</span>
                      </div>
                    </td>
                    <td>{{ row.sessionName }}</td>
                    <td>{{ row.branchName }}</td>
                    <td>{{ row.programmeCode || 'conventional' }}</td>
                    <td>{{ formatDate(row.enrolledAt) }}</td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="row.status === 'active' ? 'positive' : null">
                        {{ row.status }}
                      </span>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="pw-table-empty">No enrolments yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
          @if (auth.hasPermission('students.records.manage')) {
            <div class="pw-panel-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="openModal('transfer')">
                Transfer
              </button>
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('enrol')">
                Enrol in class
              </button>
            </div>
          }
        </section>
      }

      @if (detailTab() === 'attendance') {
        <section class="pw-table-section">
          <h2>Attendance</h2>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Recorded</th>
                  <th>Geofence</th>
                </tr>
              </thead>
              <tbody>
                @for (event of studentAttendance(); track event.id) {
                  <tr>
                    <td>{{ event.eventType }}</td>
                    <td>{{ formatDate(event.occurredAt) }}</td>
                    <td>
                      <span
                        class="pw-pill"
                        [attr.data-tone]="
                          event.withinGeofence === true ? 'positive' : event.withinGeofence === false ? 'warning' : null
                        "
                      >
                        {{ event.withinGeofence == null ? 'n/a' : event.withinGeofence ? 'inside' : 'outside' }}
                      </span>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="pw-table-empty">No attendance events for this student.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (detailTab() === 'exams') {
        <section class="pw-table-section">
          <h2>Exam results</h2>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Paper</th>
                  <th>Score</th>
                  <th>Graded</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                @for (exam of studentExams(); track exam.id) {
                  <tr>
                    <td>{{ exam.paperTitle }}</td>
                    <td>{{ exam.scoreMarks }} / {{ exam.totalMarks }}</td>
                    <td>{{ formatDate(exam.gradedAt) }}</td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="exam.locked ? 'positive' : 'warning'">
                        {{ exam.locked ? 'locked' : 'provisional' }}
                      </span>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No exam results yet.</td></tr>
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
          { label: 'Students' }
        ]"
        title="Students"
        subtitle="Manage all student records, admissions and enrolments."
      >
        @if (auth.hasPermission('students.reports.export')) {
          <button type="button" class="pw-button pw-button-secondary" (click)="exportStudentsCsv()">
            Export
          </button>
        }
        @if (auth.hasPermission('students.admissions.manage')) {
          <button type="button" class="pw-button pw-button-secondary" (click)="openModal('admission')">
            New admission
          </button>
        }
        @if (auth.hasPermission('family.access.grant')) {
          <button type="button" class="pw-button pw-button-secondary" (click)="openModal('family')">
            Family access
          </button>
        }
        @if (auth.hasPermission('students.records.manage')) {
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('student')">
            + Add Student
          </button>
        }
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-kpi-grid" aria-label="Student summary">
        <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="people" /></span>
            <div class="pw-kpi-copy">
              <span>Total Students</span>
              <strong>{{ students().length }}</strong>
              <em>Directory roll</em>
            </div>
          </article>
        <article class="pw-kpi" data-tone="mint">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="heart" /></span>
            <div class="pw-kpi-copy">
              <span>Active</span>
              <strong>{{ activeStudentCount() }}</strong>
              <em>{{ inactiveStudentCount() }} inactive / other</em>
            </div>
          </article>
        <article class="pw-kpi" data-tone="gold">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="book" /></span>
            <div class="pw-kpi-copy">
              <span>Open Admissions</span>
              <strong>{{ report()?.openAdmissions ?? admissions().length }}</strong>
              <em>Pipeline applications</em>
            </div>
          </article>
        <article class="pw-kpi" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="search" /></span>
            <div class="pw-kpi-copy">
              <span>Matching Filters</span>
              <strong>{{ filteredStudents().length }}</strong>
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
            (input)="onQueryInput($any($event.target).value || '')"
            placeholder="Search students by name, admission no., or class..."
            aria-label="Search students"
          />
        </label>
        <select class="pw-filter" [value]="classFilter()" (change)="classFilter.set($any($event.target).value); page.set(1)">
          <option value="all">All Classes</option>
          @for (klass of classes(); track klass.id) {
            <option [value]="klass.id">{{ klass.name }}</option>
          }
        </select>
        <select class="pw-filter" [value]="genderFilter()" (change)="genderFilter.set($any($event.target).value); page.set(1)">
          <option value="all">All Genders</option>
          <option value="female">Female</option>
          <option value="male">Male</option>
          <option value="other">Other</option>
          <option value="unspecified">Unspecified</option>
        </select>
        <select class="pw-filter" [value]="statusFilter()" (change)="statusFilter.set($any($event.target).value); page.set(1)">
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="alumni">Alumni</option>
          <option value="withdrawn">Withdrawn</option>
          <option value="transferred">Transferred</option>
          <option value="prospect">Prospect</option>
        </select>
      </div>

      <div class="pw-table-wrap">
        <table class="pw-table">
          <thead>
            <tr>
              <th>Admission No.</th>
              <th>Full Name</th>
              <th>Class</th>
              <th>Gender</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (student of pagedStudents(); track student.id) {
              <tr>
                <td>{{ student.admissionNumber }}</td>
                <td>{{ student.firstName }} {{ student.lastName }}</td>
                <td>{{ student.className || '—' }}</td>
                <td>{{ genderLabel(student.gender) }}</td>
                <td>
                  <span class="pw-pill" [attr.data-tone]="student.status === 'active' ? 'positive' : null">
                    {{ student.status }}
                  </span>
                </td>
                <td>
                  <button type="button" class="pw-row-menu" (click)="selectStudent(student)" aria-label="Open student">
                    ⋯
                  </button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="pw-table-empty">No students match these filters.</td>
              </tr>
            }
          </tbody>
        </table>
      </div>

      <div class="pw-pagination">
        <span>
          Showing {{ pageStart() }} – {{ pageEnd() }} of {{ filteredStudents().length }} students
        </span>
        <div class="pw-pagination-controls">
          <button type="button" class="pw-page-btn" (click)="page.set(page() - 1)" [disabled]="page() <= 1">‹</button>
          @for (n of pageNumbers(); track n) {
            <button
              type="button"
              class="pw-page-btn"
              [class.is-active]="page() === n"
              (click)="page.set(n)"
            >
              {{ n }}
            </button>
          }
          <button
            type="button"
            class="pw-page-btn"
            (click)="page.set(page() + 1)"
            [disabled]="page() >= totalPages()"
          >
            ›
          </button>
        </div>
      </div>
    }

    @if (!selected()) {
      @if (auth.hasPermission('students.admissions.family_review')) {
        <section class="pw-table-section pw-list-panels">
          <h2>Family portal applications</h2>
          <p>{{ familyAdmissions().length }} submissions awaiting review</p>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Guardian</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (item of familyAdmissions(); track item.id) {
                  <tr>
                    <td>{{ item.applicantFirstName }} {{ item.applicantLastName }}</td>
                    <td>{{ item.guardianName }} · {{ item.guardianEmail }}</td>
                    <td><span class="pw-pill">{{ item.status }}</span></td>
                    <td>
                      @if (item.status === 'submitted') {
                        <div class="pw-cell-actions">
                          <button type="button" class="pw-button pw-button-primary" (click)="reviewFamilyAdmission(item.id, 'accepted')">Accept</button>
                          <button type="button" class="pw-button pw-button-secondary" (click)="reviewFamilyAdmission(item.id, 'rejected')">Reject</button>
                        </div>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No family applications yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
      <section class="pw-table-section pw-list-panels">
        <h2>Admissions</h2>
        <p>{{ admissions().length }} applications in the pipeline</p>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead>
              <tr>
                <th>Applicant</th>
                <th>Application No.</th>
                <th>Guardian</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (item of admissions(); track item.id) {
                <tr>
                  <td>{{ item.firstName }} {{ item.lastName }}</td>
                  <td>{{ item.applicationNumber }}</td>
                  <td>{{ item.guardianName || '—' }}</td>
                  <td><span class="pw-pill">{{ item.status }}</span></td>
                  <td>
                    <div class="pw-cell-actions">
                      @if (auth.hasPermission('students.admissions.manage') && item.status === 'submitted') {
                        <button type="button" class="pw-button pw-button-secondary" (click)="transition(item.id, 'start_review')">Review</button>
                      }
                      @if (auth.hasPermission('students.admissions.manage') && item.status === 'under_review') {
                        <button type="button" class="pw-button pw-button-secondary" (click)="transition(item.id, 'offer')">Offer</button>
                      }
                      @if (auth.hasPermission('students.admissions.manage') && item.status === 'offered') {
                        <button type="button" class="pw-button pw-button-secondary" (click)="transition(item.id, 'accept')">Accept</button>
                      }
                      @if (auth.hasPermission('students.admissions.manage') && item.status === 'accepted') {
                        <button type="button" class="pw-button pw-button-primary" (click)="enrollAdmission(item)">Enroll</button>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="pw-table-empty">No applications yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    } @else if (modal() === 'student') {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Students', action: 'list' },
          { label: editingStudentId() ? 'Edit student' : 'Add student' }
        ]"
        [title]="editingStudentId() ? 'Edit student' : 'Add student'"
        [subtitle]="
          editingStudentId()
            ? 'Update the enrolment record. Guardian details are managed separately.'
            : 'Register a student with full enrolment details and a primary guardian.'
        "
        (crumbAction)="closeModal()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-form-panel" aria-label="Student form">
        <form class="pw-form" [formGroup]="studentForm" (ngSubmit)="saveStudent()">
          <fieldset class="pw-form-section">
            <legend>Personal</legend>
            <div class="pw-form-grid">
              <label class="pw-field">
                <span>Branch</span>
                <select formControlName="homeBranchId">
                  <option value="">Select branch</option>
                  @for (branch of branches(); track branch.id) {
                    <option [value]="branch.id">{{ branch.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Gender</span>
                <select formControlName="gender">
                  @for (opt of genderOptions; track opt.value) {
                    <option [value]="opt.value">{{ opt.label }}</option>
                  }
                </select>
              </label>
              <label class="pw-field"><span>First name</span><input formControlName="firstName" autocomplete="off" /></label>
              <label class="pw-field"><span>Last name</span><input formControlName="lastName" autocomplete="off" /></label>
              <label class="pw-field"><span>Other names</span><input formControlName="otherNames" autocomplete="off" /></label>
              <label class="pw-field">
                <span>Date of birth</span>
                <input type="date" formControlName="dateOfBirth" [max]="today" />
              </label>
              <label class="pw-field">
                <span>Blood group</span>
                <select formControlName="bloodGroup">
                  <option value="">Not recorded</option>
                  @for (group of bloodGroups; track group) {
                    <option [value]="group">{{ group }}</option>
                  }
                </select>
              </label>
              <label class="pw-field"><span>Religion</span><input formControlName="religion" autocomplete="off" /></label>
            </div>
          </fieldset>

          <fieldset class="pw-form-section">
            <legend>Residence and origin</legend>
            <div class="pw-form-grid">
              <label class="pw-field"><span>Nationality</span><input formControlName="nationality" autocomplete="off" /></label>
              <label class="pw-field">
                <span>State of origin</span>
                <select formControlName="stateOfOriginCode" (change)="onOriginStateChange()">
                  <option value="">Not recorded</option>
                  @for (state of states; track state.code) {
                    <option [value]="state.code">{{ state.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>LGA of origin</span>
                <select formControlName="lgaOfOrigin" [disabled]="!studentForm.controls.stateOfOriginCode.value">
                  <option value="">{{ studentForm.controls.stateOfOriginCode.value ? 'Select LGA' : 'Select state first' }}</option>
                  @for (lga of originLgaOptions(); track lga) {
                    <option [value]="lga">{{ lga }}</option>
                  }
                </select>
              </label>
              <label class="pw-field pw-span-2">
                <span>Home address</span>
                <textarea rows="2" formControlName="addressLine"></textarea>
              </label>
            </div>
          </fieldset>

          <fieldset class="pw-form-section">
            <legend>Disability</legend>
            <label class="pw-check">
              <input type="checkbox" formControlName="hasDisability" />
              <span>This student has a disability</span>
            </label>
            @if (studentForm.controls.hasDisability.value) {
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
                  <textarea rows="2" formControlName="disabilityNotes" placeholder="Support needs, assistive devices, medical advice"></textarea>
                </label>
              </div>
            }
          </fieldset>

          @if (!editingStudentId()) {
            <fieldset class="pw-form-section">
              <legend>Guardian</legend>
              <div class="pw-form-grid">
                <label class="pw-field"><span>Full name</span><input formControlName="guardianName" autocomplete="off" /></label>
                <label class="pw-field">
                  <span>Relationship</span>
                  <select formControlName="guardianRelationship">
                    @for (opt of relationshipOptions; track opt.value) {
                      <option [value]="opt.value">{{ opt.label }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field"><span>Phone</span><input type="tel" formControlName="guardianPhone" autocomplete="off" /></label>
                <label class="pw-field"><span>Email</span><input type="email" formControlName="guardianEmail" autocomplete="off" /></label>
                <label class="pw-field pw-span-2">
                  <span>Address</span>
                  <textarea rows="2" formControlName="guardianAddressLine"></textarea>
                </label>
              </div>
            </fieldset>
          }

          <div class="pw-form-actions">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="studentForm.invalid || busy()">
              {{ editingStudentId() ? 'Save changes' : 'Create student' }}
            </button>
          </div>
        </form>
      </section>
    } @else if (modal() === 'admission') {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Students', action: 'list' },
          { label: 'New admission' }
        ]"
        title="New admission"
        subtitle="Submit an application into the admissions pipeline."
        (crumbAction)="closeModal()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-form-panel" aria-label="Admission form">
        <form class="pw-form" [formGroup]="admissionForm" (ngSubmit)="createAdmission()">
          <fieldset class="pw-form-section">
            <legend>Applicant</legend>
            <div class="pw-form-grid">
              <label class="pw-field">
                <span>Branch</span>
                <select formControlName="branchId">
                  <option value="">Select branch</option>
                  @for (branch of branches(); track branch.id) {
                    <option [value]="branch.id">{{ branch.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Target class</span>
                <select formControlName="targetClassId">
                  <option value="">Optional</option>
                  @for (klass of classesForBranch(admissionForm.controls.branchId.value); track klass.id) {
                    <option [value]="klass.id">{{ klass.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field"><span>First name</span><input formControlName="firstName" autocomplete="off" /></label>
              <label class="pw-field"><span>Last name</span><input formControlName="lastName" autocomplete="off" /></label>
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
            </div>
          </fieldset>

          <fieldset class="pw-form-section">
            <legend>Guardian</legend>
            <div class="pw-form-grid">
              <label class="pw-field"><span>Full name</span><input formControlName="guardianName" autocomplete="off" /></label>
              <label class="pw-field">
                <span>Relationship</span>
                <select formControlName="guardianRelationship">
                  @for (opt of relationshipOptions; track opt.value) {
                    <option [value]="opt.value">{{ opt.label }}</option>
                  }
                </select>
              </label>
              <label class="pw-field"><span>Phone</span><input type="tel" formControlName="guardianPhone" autocomplete="off" /></label>
              <label class="pw-field"><span>Email</span><input type="email" formControlName="guardianEmail" autocomplete="off" /></label>
            </div>
          </fieldset>

          <div class="pw-form-actions">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="admissionForm.invalid || busy()">
              Submit application
            </button>
          </div>
        </form>
      </section>
    } @else if (modal() === 'family') {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Students', action: 'list' },
          { label: 'Family access' }
        ]"
        title="Grant family access"
        subtitle="Create a guardian login linked to a student."
        (crumbAction)="closeModal()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
      </pw-page-header>

      <section class="pw-form-panel" aria-label="Family access form">
        <form class="pw-form" [formGroup]="familyForm" (ngSubmit)="grantFamily()">
          <fieldset class="pw-form-section">
            <legend>Guardian account</legend>
            <div class="pw-form-grid">
              <label class="pw-field">
                <span>Student</span>
                <select formControlName="studentId">
                  <option value="">Select student</option>
                  @for (student of students(); track student.id) {
                    <option [value]="student.id">{{ student.firstName }} {{ student.lastName }}</option>
                  }
                </select>
              </label>
              <label class="pw-field"><span>Guardian display name</span><input formControlName="displayName" /></label>
              <label class="pw-field"><span>Guardian email</span><input type="email" formControlName="email" /></label>
              <label class="pw-field"><span>Temporary password</span><input type="password" formControlName="password" /></label>
            </div>
          </fieldset>
          <div class="pw-form-actions">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="familyForm.invalid || busy()">
              Grant access
            </button>
          </div>
        </form>
      </section>
    } @else if (modal() === 'enrol') {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Students', action: 'list' },
          { label: 'Enrol student' }
        ]"
        title="Enrol student"
        subtitle="Place this student into a class for the current structure."
        (crumbAction)="closeModal()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
      </pw-page-header>

      @if (selected(); as student) {
        <section class="pw-form-panel" aria-label="Enrolment form">
          <form class="pw-form" [formGroup]="enrollForm" (ngSubmit)="enrollStudent(student)">
            <fieldset class="pw-form-section">
              <legend>Placement</legend>
              <div class="pw-form-grid">
                <label class="pw-field">
                  <span>Class</span>
                  <select formControlName="classId">
                    <option value="">Select class</option>
                    @for (klass of classesForBranch(student.homeBranchId); track klass.id) {
                      <option [value]="klass.id">{{ klass.name }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field">
                  <span>Programme</span>
                  <select formControlName="programmeCode">
                    @for (opt of programmeOptions(); track opt.code) {
                      <option [value]="opt.code">{{ opt.label }}</option>
                    }
                  </select>
                </label>
              </div>
            </fieldset>
            <div class="pw-form-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
              <button class="pw-button pw-button-primary" type="submit" [disabled]="enrollForm.invalid || busy()">
                Enrol student
              </button>
            </div>
          </form>
        </section>
      }
    } @else if (modal() === 'transfer') {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Students', action: 'list' },
          { label: 'Transfer student' }
        ]"
        title="Transfer student"
        subtitle="Move the student to another campus class. Both branches must be in your scope."
        (crumbAction)="closeModal()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
      </pw-page-header>

      @if (selected(); as student) {
        <section class="pw-form-panel" aria-label="Transfer form">
          <form class="pw-form" [formGroup]="transferForm" (ngSubmit)="transferStudent(student)">
            <fieldset class="pw-form-section">
              <legend>Destination</legend>
              <div class="pw-form-grid">
                <label class="pw-field">
                  <span>Destination campus</span>
                  <select formControlName="toBranchId">
                    <option value="">Select campus</option>
                    @for (branch of branches(); track branch.id) {
                      @if (branch.id !== student.homeBranchId) {
                        <option [value]="branch.id">{{ branch.name }}</option>
                      }
                    }
                  </select>
                </label>
                <label class="pw-field">
                  <span>Destination class</span>
                  <select formControlName="toClassId">
                    <option value="">Select class</option>
                    @for (klass of classesForBranch(transferForm.controls.toBranchId.value); track klass.id) {
                      <option [value]="klass.id">{{ klass.name }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field pw-span-2"><span>Reason</span><input formControlName="reason" /></label>
              </div>
            </fieldset>
            <div class="pw-form-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
              <button class="pw-button pw-button-primary" type="submit" [disabled]="transferForm.invalid || busy()">
                Transfer student
              </button>
            </div>
          </form>
        </section>
      }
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
export class PeoplePageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly branchContext = inject(BranchContextService);

  readonly institution = inject(InstitutionProfileService);
  readonly programmeOptions = computed(() => {
    const options: Array<{ code: string; label: string }> = PROGRAMME_OPTIONS.filter(
      (opt) => opt.code !== 'islamiyyah' || this.institution.islamiyyah(),
    ).map((opt) => ({ code: opt.code, label: opt.label }));
    if (this.institution.tvet()) {
      options.push({ code: 'tvet', label: 'TVET / non-formal' });
    }
    return options;
  });
  readonly states = NIGERIA_STATES;
  readonly bloodGroups = BLOOD_GROUPS;
  readonly genderOptions = GENDER_OPTIONS;
  readonly disabilityOptions = DISABILITY_OPTIONS;
  readonly relationshipOptions = RELATIONSHIP_OPTIONS;
  readonly today = new Date().toISOString().slice(0, 10);

  readonly branches = signal<BranchSummary[]>([]);
  readonly classes = signal<ClassSummary[]>([]);
  readonly admissions = signal<AdmissionSummary[]>([]);
  readonly familyAdmissions = signal<FamilyAdmissionRow[]>([]);
  readonly students = signal<StudentSummary[]>([]);
  readonly report = signal<StudentReport | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly modal = signal<'student' | 'admission' | 'family' | 'enrol' | 'transfer' | null>(null);
  readonly editingStudentId = signal<string | null>(null);
  readonly selected = signal<StudentSummary | null>(null);
  readonly detail = signal<StudentDetail | null>(null);
  readonly detailTab = signal<'overview' | 'academics' | 'attendance' | 'exams'>('overview');
  readonly enrollments = signal<EnrollmentRow[]>([]);
  readonly studentAttendance = signal<StudentAttendanceRow[]>([]);
  readonly studentExams = signal<StudentExamRow[]>([]);
  readonly query = signal('');
  readonly statusFilter = signal('all');
  readonly classFilter = signal('all');
  readonly genderFilter = signal('all');
  readonly page = signal(1);
  readonly pageSize = 10;

  readonly filteredStudents = computed(() => {
    const q = this.query().trim().toLowerCase();
    const status = this.statusFilter();
    const classId = this.classFilter();
    const gender = this.genderFilter();
    return this.students().filter((student) => {
      if (status !== 'all' && student.status !== status) {
        return false;
      }
      if (classId !== 'all' && student.classId !== classId) {
        return false;
      }
      if (gender !== 'all' && (student.gender || 'unspecified') !== gender) {
        return false;
      }
      if (!q) {
        return true;
      }
      const hay =
        `${student.admissionNumber} ${student.firstName} ${student.lastName} ${student.className || ''}`.toLowerCase();
      return hay.includes(q);
    });
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredStudents().length / this.pageSize)));

  readonly pagedStudents = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.filteredStudents().slice(start, start + this.pageSize);
  });

  readonly pageNumbers = computed(() => {
    const total = this.totalPages();
    const current = this.page();
    const window = 5;
    let start = Math.max(1, current - 2);
    let end = Math.min(total, start + window - 1);
    start = Math.max(1, end - window + 1);
    const pages: number[] = [];
    for (let i = start; i <= end; i += 1) {
      pages.push(i);
    }
    return pages;
  });

  readonly primaryGuardian = computed(() => {
    const guardians = this.detail()?.guardians ?? [];
    return guardians.find((g) => g.isPrimary) ?? guardians[0] ?? null;
  });

  readonly admissionForm = this.fb.nonNullable.group({
    branchId: ['', Validators.required],
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    dateOfBirth: [''],
    gender: ['unspecified'],
    guardianName: ['', [Validators.required, Validators.minLength(2)]],
    guardianRelationship: ['guardian'],
    guardianPhone: [''],
    guardianEmail: ['', Validators.email],
    targetClassId: [''],
  });

  private static studentFormDefaults() {
    return {
      homeBranchId: '',
      firstName: '',
      lastName: '',
      otherNames: '',
      dateOfBirth: '',
      gender: 'unspecified',
      nationality: 'Nigerian',
      stateOfOriginCode: '',
      lgaOfOrigin: '',
      addressLine: '',
      religion: '',
      bloodGroup: '',
      hasDisability: false,
      disabilityCategory: '',
      disabilityNotes: '',
      guardianName: '',
      guardianRelationship: 'guardian',
      guardianPhone: '',
      guardianEmail: '',
      guardianAddressLine: '',
    };
  }

  readonly studentForm = this.fb.nonNullable.group(
    {
      homeBranchId: ['', Validators.required],
      firstName: ['', Validators.required],
      lastName: ['', Validators.required],
      otherNames: [''],
      dateOfBirth: [''],
      gender: ['unspecified'],
      nationality: ['Nigerian', Validators.minLength(2)],
      stateOfOriginCode: [''],
      lgaOfOrigin: [''],
      addressLine: [''],
      religion: [''],
      bloodGroup: [''],
      hasDisability: [false],
      disabilityCategory: [''],
      disabilityNotes: [''],
      guardianName: ['', [Validators.required, Validators.minLength(2)]],
      guardianRelationship: ['guardian'],
      guardianPhone: [''],
      guardianEmail: ['', Validators.email],
      guardianAddressLine: [''],
    },
    { validators: disabilityCategoryRequired },
  );

  readonly familyForm = this.fb.nonNullable.group({
    studentId: ['', Validators.required],
    displayName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  readonly enrollForm = this.fb.nonNullable.group({
    classId: ['', Validators.required],
    programmeCode: [''],
  });

  readonly transferForm = this.fb.nonNullable.group({
    toBranchId: ['', Validators.required],
    toClassId: ['', Validators.required],
    reason: [''],
  });

  pageStart() {
    if (!this.filteredStudents().length) {
      return 0;
    }
    return (this.page() - 1) * this.pageSize + 1;
  }

  pageEnd() {
    return Math.min(this.page() * this.pageSize, this.filteredStudents().length);
  }

  activeStudentCount() {
    return this.students().filter((student) => student.status === 'active').length;
  }

  inactiveStudentCount() {
    return Math.max(0, this.students().length - this.activeStudentCount());
  }

  openModal(kind: 'student' | 'admission' | 'family' | 'enrol' | 'transfer') {
    this.error.set('');
    if (kind === 'student') {
      this.editingStudentId.set(null);
      this.studentForm.reset(PeoplePageComponent.studentFormDefaults());
      const preferred = this.branchContext.branchId();
      if (preferred) {
        this.studentForm.patchValue({ homeBranchId: preferred });
      }
    }
    this.modal.set(kind);
  }

  openEditStudent(student: StudentSummary) {
    this.error.set('');
    this.editingStudentId.set(student.id);
    this.studentForm.reset({
      ...PeoplePageComponent.studentFormDefaults(),
      homeBranchId: student.homeBranchId,
      firstName: student.firstName,
      lastName: student.lastName,
      otherNames: student.otherNames ?? '',
      dateOfBirth: student.dateOfBirth ? student.dateOfBirth.slice(0, 10) : '',
      gender: student.gender || 'unspecified',
      nationality: student.nationality ?? '',
      stateOfOriginCode: student.stateOfOriginCode ?? '',
      lgaOfOrigin: student.lgaOfOrigin ?? '',
      addressLine: student.addressLine ?? '',
      religion: student.religion ?? '',
      bloodGroup: student.bloodGroup ?? '',
      hasDisability: Boolean(student.hasDisability),
      disabilityCategory: student.disabilityCategory ?? '',
      disabilityNotes: student.disabilityNotes ?? '',
    });
    this.originLgaTick.update((n) => n + 1);
    this.modal.set('student');
  }

  closeModal() {
    this.modal.set(null);
    this.editingStudentId.set(null);
  }

  readonly originLgaTick = signal(0);

  originLgaOptions() {
    this.originLgaTick();
    return nigeriaLgaOptions(
      this.studentForm.controls.stateOfOriginCode.value,
      this.studentForm.controls.lgaOfOrigin.value,
    );
  }

  onOriginStateChange() {
    this.studentForm.patchValue({ lgaOfOrigin: '' });
    this.originLgaTick.update((n) => n + 1);
  }

  onQueryInput(value: string) {
    this.query.set(value);
    this.page.set(1);
  }

  selectStudent(student: StudentSummary) {
    this.selected.set(student);
    this.detail.set(null);
    this.detailTab.set('overview');
    this.enrollments.set([]);
    this.studentAttendance.set([]);
    this.studentExams.set([]);
    this.http.get<StudentDetail>(`${API_BASE}/tenant/students/${student.id}`).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.selected.set(detail);
      },
      error: () => this.detail.set(null),
    });
  }

  clearSelection() {
    this.selected.set(null);
    this.detail.set(null);
    this.detailTab.set('overview');
    this.enrollments.set([]);
    this.studentAttendance.set([]);
    this.studentExams.set([]);
  }

  openDetailTab(tab: 'academics' | 'attendance' | 'exams', student: StudentSummary) {
    if (tab === 'attendance' && !this.auth.hasPermission('attendance.records.view')) {
      return;
    }
    this.detailTab.set(tab);
    if (tab === 'academics') {
      this.loadEnrollments(student.id);
    } else if (tab === 'attendance') {
      this.loadStudentAttendance(student);
    } else if (tab === 'exams') {
      this.loadStudentExams(student.id);
    }
  }

  genderLabel(gender?: string | null) {
    if (!gender || gender === 'unspecified') {
      return '—';
    }
    return gender.charAt(0).toUpperCase() + gender.slice(1);
  }

  stateLabel(code?: string | null) {
    return nigeriaStateName(code);
  }

  disabilityLabel(category?: string | null) {
    if (!category) {
      return '—';
    }
    return this.disabilityOptions.find((opt) => opt.value === category)?.label ?? category;
  }

  relationshipLabel(value?: string | null) {
    if (!value) {
      return '—';
    }
    return (
      this.relationshipOptions.find((opt) => opt.value === value.toLowerCase())?.label ??
      value.charAt(0).toUpperCase() + value.slice(1)
    );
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

  formatDate(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  exportStudentsCsv() {
    const rows = this.filteredStudents();
    const header = [
      'admissionNumber',
      'firstName',
      'lastName',
      'className',
      'gender',
      'hasDisability',
      'disabilityCategory',
      'status',
    ];
    const lines = [
      header.join(','),
      ...rows.map((student) =>
        [
          student.admissionNumber,
          student.firstName,
          student.lastName,
          student.className || '',
          student.gender || '',
          student.hasDisability ? 'yes' : 'no',
          student.hasDisability ? (student.disabilityCategory ?? '') : '',
          student.status,
        ]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `students-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private loadEnrollments(studentId: string) {
    this.http.get<EnrollmentRow[]>(`${API_BASE}/tenant/students/${studentId}/enrollments`).subscribe({
      next: (rows) => this.enrollments.set(rows),
      error: () => this.enrollments.set([]),
    });
  }

  private loadStudentAttendance(student: StudentSummary) {
    this.http
      .get<StudentAttendanceRow[]>(`${API_BASE}/tenant/attendance/events`, {
        params: {
          branchId: student.homeBranchId,
          subjectId: student.id,
          subjectType: 'student',
        },
      })
      .subscribe({
        next: (rows) => this.studentAttendance.set(rows),
        error: () => this.studentAttendance.set([]),
      });
  }

  private loadStudentExams(studentId: string) {
    if (
      !this.auth.hasPermission('exams.results.view') &&
      !this.auth.hasPermission('exams.results.manage')
    ) {
      this.studentExams.set([]);
      return;
    }
    this.http
      .get<StudentExamRow[]>(`${API_BASE}/tenant/exams/results`, { params: { studentId } })
      .subscribe({
        next: (rows) => this.studentExams.set(rows),
        error: () => this.studentExams.set([]),
      });
  }

  studentInitials(student: StudentSummary) {
    return ((student.firstName?.[0] || '') + (student.lastName?.[0] || '')).toUpperCase();
  }

  ngOnInit() {
    this.reload();
  }

  classesForBranch(branchId: string): ClassSummary[] {
    if (!branchId) {
      return [];
    }
    return this.classes().filter((klass) => klass.branchId === branchId);
  }

  branchLabel(branchId: string): string {
    return this.branches().find((b) => b.id === branchId)?.name ?? 'Unknown';
  }

  reload() {
    this.error.set('');
    void this.branchContext.ensureLoaded();
    this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
      next: (rows) => {
        this.branches.set(rows);
        const preferred = this.branchContext.branchId() ?? rows[0]?.id ?? '';
        if (preferred && !this.admissionForm.value.branchId) {
          this.admissionForm.patchValue({ branchId: preferred });
        }
      },
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load branches'),
    });
    this.http.get<ClassSummary[]>(`${API_BASE}/tenant/academics/classes`).subscribe({
      next: (rows) => this.classes.set(rows),
      error: () => undefined,
    });
    if (this.auth.hasPermission('students.admissions.view')) {
      this.http.get<AdmissionSummary[]>(`${API_BASE}/tenant/admissions`).subscribe({
        next: (rows) => this.admissions.set(rows),
        error: (err) => this.error.set(err?.error?.message ?? 'Failed to load admissions'),
      });
    }
    if (this.auth.hasPermission('students.admissions.family_review')) {
      this.http
        .get<FamilyAdmissionRow[]>(`${API_BASE}/tenant/family/admissions`, {
          params: { status: 'submitted' },
        })
        .subscribe({
          next: (rows) => this.familyAdmissions.set(rows),
          error: () => this.familyAdmissions.set([]),
        });
    }
    if (this.auth.hasPermission('students.records.view')) {
      this.http.get<StudentSummary[]>(`${API_BASE}/tenant/students`).subscribe({
        next: (rows) => this.students.set(rows),
        error: (err) => this.error.set(err?.error?.message ?? 'Failed to load students'),
      });
    }
    if (this.auth.hasPermission('students.reports.export')) {
      this.http.get<StudentReport>(`${API_BASE}/tenant/reports/students`).subscribe({
        next: (rows) => this.report.set(rows),
        error: () => undefined,
      });
    }
  }

  createAdmission() {
    if (this.admissionForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.admissionForm.getRawValue();
    this.http
      .post(`${API_BASE}/tenant/admissions`, {
        branchId: raw.branchId,
        firstName: raw.firstName.trim(),
        lastName: raw.lastName.trim(),
        dateOfBirth: raw.dateOfBirth || undefined,
        gender: raw.gender || 'unspecified',
        guardianName: raw.guardianName.trim(),
        guardianRelationship: raw.guardianRelationship || undefined,
        guardianPhone: raw.guardianPhone.trim() || undefined,
        guardianEmail: raw.guardianEmail.trim() || undefined,
        targetClassId: raw.targetClassId || undefined,
        submit: true,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.admissionForm.reset({
            branchId: '',
            firstName: '',
            lastName: '',
            dateOfBirth: '',
            gender: 'unspecified',
            guardianName: '',
            guardianRelationship: 'guardian',
            guardianPhone: '',
            guardianEmail: '',
            targetClassId: '',
          });
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Admission create failed');
        },
      });
  }

  saveStudent() {
    if (this.studentForm.invalid) {
      return;
    }
    const editingId = this.editingStudentId();
    this.busy.set(true);
    const raw = this.studentForm.getRawValue();
    const text = (value: string) => value.trim();
    const hasDisability = raw.hasDisability;
    const disabilityCategory = hasDisability ? raw.disabilityCategory : null;
    const disabilityNotes = hasDisability ? text(raw.disabilityNotes) || null : null;

    if (editingId) {
      this.http
        .put(`${API_BASE}/tenant/students/${editingId}`, {
          homeBranchId: raw.homeBranchId,
          firstName: text(raw.firstName),
          lastName: text(raw.lastName),
          otherNames: text(raw.otherNames) || null,
          dateOfBirth: raw.dateOfBirth || null,
          gender: raw.gender,
          nationality: text(raw.nationality) || null,
          stateOfOriginCode: raw.stateOfOriginCode || null,
          lgaOfOrigin: text(raw.lgaOfOrigin) || null,
          addressLine: text(raw.addressLine) || null,
          religion: text(raw.religion) || null,
          bloodGroup: raw.bloodGroup || null,
          hasDisability,
          disabilityCategory,
          disabilityNotes,
        })
        .subscribe({
          next: () => {
            this.busy.set(false);
            this.closeModal();
            const current = this.selected();
            if (current && current.id === editingId) {
              this.refreshSelected(current);
            }
            this.reload();
          },
          error: (err) => {
            this.busy.set(false);
            this.error.set(err?.error?.message ?? 'Student update failed');
          },
        });
      return;
    }

    this.http
      .post(`${API_BASE}/tenant/students`, {
        homeBranchId: raw.homeBranchId,
        firstName: text(raw.firstName),
        lastName: text(raw.lastName),
        otherNames: text(raw.otherNames) || undefined,
        dateOfBirth: raw.dateOfBirth || undefined,
        gender: raw.gender,
        nationality: text(raw.nationality) || undefined,
        stateOfOriginCode: raw.stateOfOriginCode || null,
        lgaOfOrigin: text(raw.lgaOfOrigin) || null,
        addressLine: text(raw.addressLine) || null,
        religion: text(raw.religion) || null,
        bloodGroup: raw.bloodGroup || null,
        hasDisability,
        disabilityCategory,
        disabilityNotes,
        guardian: {
          fullName: text(raw.guardianName),
          relationship: raw.guardianRelationship || 'guardian',
          phone: text(raw.guardianPhone) || undefined,
          email: text(raw.guardianEmail) || undefined,
          addressLine: text(raw.guardianAddressLine) || null,
        },
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.studentForm.reset(PeoplePageComponent.studentFormDefaults());
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Student create failed');
        },
      });
  }

  private refreshSelected(student: StudentSummary) {
    this.http.get<StudentDetail>(`${API_BASE}/tenant/students/${student.id}`).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.selected.set(detail);
      },
      error: () => undefined,
    });
  }

  reviewFamilyAdmission(id: string, decision: 'accepted' | 'rejected') {
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/family/admissions/${id}/review`, { decision })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Family application review failed');
        },
      });
  }

  transition(id: string, action: string) {
    this.busy.set(true);
    this.http.post(`${API_BASE}/tenant/admissions/${id}/transition`, { action }).subscribe({
      next: () => {
        this.busy.set(false);
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Transition failed');
      },
    });
  }

  grantFamily() {
    if (this.familyForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.familyForm.getRawValue();
    this.http.post(`${API_BASE}/tenant/family/access`, raw).subscribe({
      next: () => {
        this.busy.set(false);
        this.familyForm.reset({ studentId: '', displayName: '', email: '', password: '' });
        this.error.set('');
        this.closeModal();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Family access grant failed');
      },
    });
  }

  enrollAdmission(item: AdmissionSummary) {
    const classId =
      this.classesForBranch(item.branchId)[0]?.id ??
      this.classes().find((klass) => klass.branchId === item.branchId)?.id;
    if (!classId) {
      this.error.set('Create a class on this branch before enrolling');
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/admissions/${item.id}/transition`, {
        action: 'enroll',
        classId,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Enroll failed');
        },
      });
  }

  enrollStudent(student: StudentSummary) {
    if (this.enrollForm.invalid) {
      return;
    }
    const value = this.enrollForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/students/${student.id}/enrollments`, {
        classId: value.classId,
        programmeCode: value.programmeCode || undefined,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.enrollForm.reset({ classId: '', programmeCode: '' });
          this.error.set('');
          this.closeModal();
          this.loadEnrollments(student.id);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Enrolment failed');
        },
      });
  }

  transferStudent(student: StudentSummary) {
    if (this.transferForm.invalid) {
      return;
    }
    const value = this.transferForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/students/${student.id}/transfers`, {
        toBranchId: value.toBranchId,
        toClassId: value.toClassId,
        reason: value.reason || undefined,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.transferForm.reset({ toBranchId: '', toClassId: '', reason: '' });
          this.error.set('');
          this.closeModal();
          this.reload();
          this.loadEnrollments(student.id);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Transfer failed');
        },
      });
  }
}
