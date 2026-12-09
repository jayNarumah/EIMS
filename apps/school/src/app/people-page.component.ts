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

interface StudentSummary {
  id: string;
  admissionNumber: string;
  firstName: string;
  lastName: string;
  status: string;
  homeBranchId: string;
}

interface StudentReport {
  totalStudents: number;
  openAdmissions: number;
  byStatus: Record<string, number>;
  byBranch: Array<{ branchName: string; count: number }>;
}

@Component({
  selector: 'pw-people-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent],
  template: `
    <pw-page-header
      brand="People"
      title="Students"
      subtitle="Admissions lifecycle, student records, and branch-scoped enrollments."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    @if (report(); as summary) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Student report</h2>
        </header>
        <ul class="pw-list">
          <li class="pw-row">
            <div class="pw-row-copy">
              <strong>{{ summary.totalStudents }} students</strong>
              <span>{{ summary.openAdmissions }} open admissions</span>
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
      @if (auth.hasPermission('students.admissions.manage')) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New admission</h2>
          </header>
          <form class="pw-form" [formGroup]="admissionForm" (ngSubmit)="createAdmission()">
            <div class="pw-inset">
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
                <span>First name</span>
                <input formControlName="firstName" />
              </label>
              <label class="pw-field">
                <span>Last name</span>
                <input formControlName="lastName" />
              </label>
              <label class="pw-field">
                <span>Guardian name</span>
                <input formControlName="guardianName" />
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
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="admissionForm.invalid || busy()">
              Submit application
            </button>
          </form>
        </section>
      }

      @if (auth.hasPermission('students.records.manage')) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>Register student</h2>
          </header>
          <form class="pw-form" [formGroup]="studentForm" (ngSubmit)="createStudent()">
            <div class="pw-inset">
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
                <span>First name</span>
                <input formControlName="firstName" />
              </label>
              <label class="pw-field">
                <span>Last name</span>
                <input formControlName="lastName" />
              </label>
              <label class="pw-field">
                <span>Guardian name</span>
                <input formControlName="guardianName" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="studentForm.invalid || busy()">
              Create student
            </button>
          </form>
        </section>
      }

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Admissions</h2>
          <p>{{ admissions().length }}</p>
        </header>
        <ul class="pw-list">
          @for (item of admissions(); track item.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ item.firstName }} {{ item.lastName }}</strong>
                <span>{{ item.applicationNumber }} · {{ item.guardianName || 'No guardian' }}</span>
              </div>
              <div class="pw-row-actions">
                <span class="pw-pill">{{ item.status }}</span>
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
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No applications yet</span></div></li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Students</h2>
          <p>{{ students().length }}</p>
        </header>
        <ul class="pw-list">
          @for (student of students(); track student.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ student.firstName }} {{ student.lastName }}</strong>
                <span>{{ student.admissionNumber }} · {{ branchLabel(student.homeBranchId) }}</span>
              </div>
              <span class="pw-pill">{{ student.status }}</span>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No students yet</span></div></li>
          }
        </ul>
      </section>

      @if (auth.hasPermission('family.access.grant')) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>Grant family access</h2>
          </header>
          <form class="pw-form" [formGroup]="familyForm" (ngSubmit)="grantFamily()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Student</span>
                <select formControlName="studentId">
                  <option value="">Select student</option>
                  @for (student of students(); track student.id) {
                    <option [value]="student.id">{{ student.firstName }} {{ student.lastName }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Guardian display name</span>
                <input formControlName="displayName" />
              </label>
              <label class="pw-field">
                <span>Guardian email</span>
                <input type="email" formControlName="email" />
              </label>
              <label class="pw-field">
                <span>Temporary password</span>
                <input type="password" formControlName="password" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="familyForm.invalid || busy()">
              Grant access
            </button>
          </form>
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
export class PeoplePageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly branches = signal<BranchSummary[]>([]);
  readonly classes = signal<ClassSummary[]>([]);
  readonly admissions = signal<AdmissionSummary[]>([]);
  readonly students = signal<StudentSummary[]>([]);
  readonly report = signal<StudentReport | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');

  readonly admissionForm = this.fb.nonNullable.group({
    branchId: ['', Validators.required],
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    guardianName: ['', Validators.required],
    targetClassId: [''],
  });

  readonly studentForm = this.fb.nonNullable.group({
    homeBranchId: ['', Validators.required],
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    guardianName: ['', Validators.required],
  });

  readonly familyForm = this.fb.nonNullable.group({
    studentId: ['', Validators.required],
    displayName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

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
    return this.branches().find((b) => b.id === branchId)?.name ?? branchId.slice(0, 8);
  }

  reload() {
    this.error.set('');
    this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
      next: (rows) => this.branches.set(rows),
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
        firstName: raw.firstName,
        lastName: raw.lastName,
        guardianName: raw.guardianName,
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
            guardianName: '',
            targetClassId: '',
          });
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Admission create failed');
        },
      });
  }

  createStudent() {
    if (this.studentForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.studentForm.getRawValue();
    this.http
      .post(`${API_BASE}/tenant/students`, {
        homeBranchId: raw.homeBranchId,
        firstName: raw.firstName,
        lastName: raw.lastName,
        guardian: { fullName: raw.guardianName, relationship: 'guardian' },
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.studentForm.reset({
            homeBranchId: '',
            firstName: '',
            lastName: '',
            guardianName: '',
          });
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Student create failed');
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
}
