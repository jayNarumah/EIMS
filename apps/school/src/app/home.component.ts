import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface StudentReport {
  totalStudents: number;
  openAdmissions: number;
}

interface StaffReport {
  totalStaff: number;
  roleAssignmentCount: number;
}

interface BranchSummary {
  id: string;
}

interface ClassSummary {
  id: string;
}

@Component({
  selector: 'pw-home',
  standalone: true,
  imports: [PageHeaderComponent],
  template: `
    <pw-page-header
      [brand]="todayLabel"
      title="Today"
      subtitle="Live counts from branches, academics, students, and staff for this institution."
    />
    <section class="pw-group pw-glass">
      <header class="pw-group-head">
        <h2>Workspace snapshot</h2>
      </header>
      <ul class="pw-list">
        <li class="pw-row">
          <div class="pw-row-copy">
            <strong>{{ auth.user()?.displayName }}</strong>
            <span>{{ auth.user()?.email }} · {{ auth.tenantHost() }}</span>
          </div>
        </li>
        <li class="pw-row">
          <div class="pw-row-copy">
            <strong>Branches</strong>
            <span>{{ branchCount() }}</span>
          </div>
        </li>
        <li class="pw-row">
          <div class="pw-row-copy">
            <strong>Classes</strong>
            <span>{{ classCount() }}</span>
          </div>
        </li>
        <li class="pw-row">
          <div class="pw-row-copy">
            <strong>Students</strong>
            <span>{{ studentReport()?.totalStudents ?? '—' }} · open admissions {{ studentReport()?.openAdmissions ?? '—' }}</span>
          </div>
        </li>
        <li class="pw-row">
          <div class="pw-row-copy">
            <strong>Staff</strong>
            <span>{{ staffReport()?.totalStaff ?? '—' }} · role assignments {{ staffReport()?.roleAssignmentCount ?? '—' }}</span>
          </div>
        </li>
      </ul>
    </section>
  `,
})
export class HomeComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly auth = inject(AuthService);
  readonly branchCount = signal(0);
  readonly classCount = signal(0);
  readonly studentReport = signal<StudentReport | null>(null);
  readonly staffReport = signal<StaffReport | null>(null);
  readonly todayLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  ngOnInit() {
    if (this.auth.hasPermission('organization.branches.view')) {
      this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
        next: (rows) => this.branchCount.set(rows.length),
      });
    }
    if (this.auth.hasPermission('academics.classes.view')) {
      this.http.get<ClassSummary[]>(`${API_BASE}/tenant/academics/classes`).subscribe({
        next: (rows) => this.classCount.set(rows.length),
      });
    }
    if (this.auth.hasPermission('students.reports.export')) {
      this.http.get<StudentReport>(`${API_BASE}/tenant/reports/students`).subscribe({
        next: (report) => this.studentReport.set(report),
      });
    }
    if (this.auth.hasPermission('hr.reports.export')) {
      this.http.get<StaffReport>(`${API_BASE}/tenant/hr/reports/staff`).subscribe({
        next: (report) => this.staffReport.set(report),
      });
    }
  }
}
