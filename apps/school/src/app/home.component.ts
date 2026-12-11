import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import {
  IconComponent,
  LocationsMapComponent,
  PageHeaderComponent,
  coordsForCity,
  type LocationMapPin,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { BranchContextService, type BranchSummary } from './branch-context.service';

interface StudentReport {
  totalStudents: number;
  openAdmissions: number;
  byBranch?: Array<{ branchName: string; count: number }>;
  byStatus?: Record<string, number>;
}

interface StaffReport {
  totalStaff: number;
  roleAssignmentCount: number;
}

interface ClassSummary {
  id: string;
  name?: string;
}

interface AttendanceEvent {
  eventType: string;
  occurredAt?: string;
}

interface FeeInvoice {
  amountMinor: number;
  status: string;
}

interface AuditRow {
  id: string;
  action: string;
  resource: string | null;
  createdAt: string;
}

interface HomeAlert {
  message: string;
  route: string;
  queryParams?: Record<string, string>;
}

@Component({
  selector: 'pw-home',
  standalone: true,
  imports: [PageHeaderComponent, IconComponent, LocationsMapComponent, RouterLink, DatePipe],
  styles: [
    `
      .pw-home-grid {
        display: grid;
        grid-template-columns: 1.45fr 1fr;
        gap: 0.85rem;
        align-items: stretch;
      }
      .pw-home-grid > .pw-panel,
      .pw-home-insights > .pw-panel,
      .pw-home-activity {
        height: 100%;
        display: flex;
        flex-direction: column;
        box-sizing: border-box;
        box-shadow: none;
      }
      .pw-home-insights {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.85rem;
        align-items: stretch;
      }
      @media (max-width: 1100px) {
        .pw-home-insights {
          grid-template-columns: 1fr;
        }
      }
      @media (max-width: 960px) {
        .pw-home-grid {
          grid-template-columns: 1fr;
        }
      }
      .pw-home-donut {
        width: 148px;
        height: 148px;
        margin: 0.5rem auto 0;
        border-radius: 999px;
        display: grid;
        place-items: center;
        background: conic-gradient(var(--pw-accent) 0 var(--rate), var(--pw-fill) var(--rate) 100%);
      }
      .pw-home-donut-hole {
        width: 96px;
        height: 96px;
        border-radius: 999px;
        background: var(--pw-elevated);
        display: grid;
        place-items: center;
        text-align: center;
        font-size: 0.72rem;
        font-weight: 500;
        color: var(--pw-tertiary);
      }
      .pw-home-donut-hole strong {
        display: block;
        font-family: var(--pw-font-display);
        font-size: 1.5rem;
        font-weight: 700;
        letter-spacing: -0.03em;
        color: var(--pw-label);
        line-height: 1.1;
      }
      .pw-home-legend {
        display: flex;
        justify-content: center;
        flex-wrap: wrap;
        gap: 0.85rem;
        margin-top: 1rem;
        font-size: 0.75rem;
        color: var(--pw-secondary);
      }
      .pw-home-legend i {
        display: inline-block;
        width: 0.45rem;
        height: 0.45rem;
        border-radius: 999px;
        margin-right: 0.35rem;
        vertical-align: middle;
      }
      .pw-home-bars {
        display: grid;
        gap: 0.7rem;
        margin-top: 0.35rem;
      }
      .pw-home-bar-row {
        display: grid;
        grid-template-columns: 6.5rem 1fr 2.5rem;
        gap: 0.65rem;
        align-items: center;
        font-size: 0.8125rem;
      }
      .pw-home-bar-row strong {
        text-align: right;
        font-variant-numeric: tabular-nums;
        color: var(--pw-label);
      }
      .pw-home-bar-track {
        height: 0.4rem;
        border-radius: 999px;
        background: var(--pw-fill);
        border: 1px solid var(--pw-separator);
        overflow: hidden;
      }
      .pw-home-bar-fill {
        height: 100%;
        border-radius: 999px;
        background: var(--pw-accent);
      }
      .pw-home-fee-stack {
        display: grid;
        gap: 0.85rem;
        margin-top: 0.35rem;
      }
      .pw-home-fee-row {
        display: grid;
        gap: 0.4rem;
        font-size: 0.8125rem;
      }
      .pw-home-fee-row header {
        display: flex;
        justify-content: space-between;
        gap: 0.5rem;
        color: var(--pw-secondary);
      }
      .pw-home-fee-row strong {
        color: var(--pw-label);
        font-variant-numeric: tabular-nums;
      }
      .pw-home-alerts {
        list-style: none;
        margin: 0.35rem 0 0;
        padding: 0;
        display: grid;
        gap: 0.5rem;
      }
      .pw-home-alerts a {
        display: block;
        padding: 0.7rem 0.85rem;
        border-radius: var(--pw-radius-control, 0.625rem);
        border: 1px solid var(--pw-separator);
        background: var(--pw-fill);
        text-decoration: none;
        color: var(--pw-label);
        font-size: 0.8125rem;
        font-weight: 600;
      }
      .pw-home-alerts a:hover {
        border-color: color-mix(in srgb, var(--pw-accent) 28%, var(--pw-separator));
        background: color-mix(in srgb, var(--pw-accent) 6%, var(--pw-elevated));
      }
      .pw-home-activity .pw-list {
        margin-top: 0.35rem;
      }
    `,
  ],
  template: `
    <div class="pw-page">
      <pw-page-header
        [crumbs]="[{ label: 'Home' }]"
        [title]="greeting"
        [subtitle]="campusSubtitle || todayLabel"
      />

      <section class="pw-metrics" aria-label="Key metrics">
        <article class="pw-metric" data-tone="green">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="people" /></span>
          <span class="pw-metric-label">Students</span>
          <strong class="pw-metric-value">{{ formatCount(studentReport()?.totalStudents) }}</strong>
          <span class="pw-metric-hint">Active directory</span>
        </article>
        <article class="pw-metric" data-tone="gold">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="heart" /></span>
          <span class="pw-metric-label">Staff</span>
          <strong class="pw-metric-value">{{ formatCount(staffReport()?.totalStaff) }}</strong>
          <span class="pw-metric-hint">{{ staffReport()?.roleAssignmentCount ?? 0 }} role assignments</span>
        </article>
        <article class="pw-metric" data-tone="blue">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="book" /></span>
          <span class="pw-metric-label">Classes</span>
          <strong class="pw-metric-value">{{ formatCount(classesLoaded() ? classCount() : null) }}</strong>
          <span class="pw-metric-hint">Active class groups</span>
        </article>
        <article class="pw-metric" data-tone="mint">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="card" /></span>
          <span class="pw-metric-label">Fees collected</span>
          <strong class="pw-metric-value">{{ formatMoney(paidFeesMinor()) }}</strong>
          <span class="pw-metric-hint">Paid invoices total</span>
        </article>
        <article class="pw-metric" data-tone="violet">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="chart" /></span>
          <span class="pw-metric-label">Attendance</span>
          <strong class="pw-metric-value">{{ attendanceLoaded() ? attendanceRate() + '%' : '—' }}</strong>
          <span class="pw-metric-hint">
            @if (attendanceLoaded()) {
              {{ attendance().length }} recorded events
            } @else {
              Student presence rate
            }
          </span>
        </article>
        <article class="pw-metric" data-tone="amber">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="search" /></span>
          <span class="pw-metric-label">{{ sixthKpiLabel() }}</span>
          <strong class="pw-metric-value">{{ sixthKpiValue() }}</strong>
          <span class="pw-metric-hint">{{ sixthKpiHint() }}</span>
        </article>
      </section>

      <section class="pw-home-grid" aria-label="Enrolment and attendance">
        <article class="pw-panel">
          <header class="pw-panel-head">
            <h2>Campus enrolment</h2>
            <p>Students by campus on the map</p>
          </header>
          @if (campusMapPins().length) {
            <pw-locations-map
              [pins]="campusMapPins()"
              badgeTitle="Campuses"
              ariaLabel="Map of student counts by campus"
              [height]="300"
              [zoom]="11"
            />
          } @else {
            <p class="pw-hint">Add campus cities or geofences, then enrol students to populate this view.</p>
          }
        </article>

        <article class="pw-panel">
          <header class="pw-panel-head">
            <h2>Attendance</h2>
            <p>This term · recorded events</p>
          </header>
          @if (attendanceLoaded() && attendance().length) {
            <div class="pw-home-donut" [style.--rate]="attendanceRate() + '%'">
              <div class="pw-home-donut-hole">
                <strong>{{ attendanceRate() }}%</strong>
                Overall
              </div>
            </div>
            <div class="pw-home-legend">
              <span><i style="background:#2f6b3c"></i>Present {{ attendancePresent() }}</span>
              <span><i style="background:#ca8a04"></i>Late {{ attendanceLate() }}</span>
              <span><i style="background:#c2410c"></i>Absent {{ attendanceAbsent() }}</span>
            </div>
          } @else {
            <p class="pw-hint">Record attendance to see presence breakdown here.</p>
          }
        </article>
      </section>

      <section class="pw-home-insights" aria-label="Status, fees, and actions">
        <article class="pw-panel">
          <header class="pw-panel-head">
            <h2>Student status mix</h2>
            <p>Roll-up by enrolment status</p>
          </header>
          @if (statusBars().length) {
            <div class="pw-home-bars">
              @for (row of statusBars(); track row.name) {
                <div class="pw-home-bar-row">
                  <span>{{ row.name }}</span>
                  <div class="pw-home-bar-track">
                    <div class="pw-home-bar-fill" [style.width.%]="row.pct"></div>
                  </div>
                  <strong>{{ row.count }}</strong>
                </div>
              }
            </div>
          } @else {
            <p class="pw-hint">Student report status breakdown will appear when available.</p>
          }
        </article>

        <article class="pw-panel">
          <header class="pw-panel-head">
            <h2>Fee health</h2>
            <p>Paid, open, and void invoices</p>
          </header>
          @if (feesLoaded()) {
            <div class="pw-home-fee-stack">
              @for (row of feeHealthRows(); track row.label) {
                <div class="pw-home-fee-row">
                  <header>
                    <span>{{ row.label }}</span>
                    <span>{{ row.count }} invoices</span>
                  </header>
                  <div class="pw-home-bar-track">
                    <div class="pw-home-bar-fill" [style.width.%]="row.pct"></div>
                  </div>
                  <strong>{{ formatMoney(row.amountMinor) }}</strong>
                </div>
              }
            </div>
          } @else {
            <p class="pw-hint">Open fee invoices to see collection health.</p>
          }
        </article>

        <article class="pw-panel">
          <header class="pw-panel-head">
            <h2>Alerts &amp; to-dos</h2>
            <p>From live operational gaps</p>
          </header>
          @if (alerts().length) {
            <ul class="pw-home-alerts">
              @for (alert of alerts(); track alert.message) {
                <li>
                  <a [routerLink]="alert.route" [queryParams]="alert.queryParams">{{ alert.message }}</a>
                </li>
              }
            </ul>
          } @else {
            <p class="pw-hint">No outstanding actions from current data.</p>
          }
        </article>
      </section>

      @if (canViewAudit() && auditRows().length) {
        <article class="pw-panel pw-home-activity" aria-label="Recent activity">
          <header class="pw-panel-head">
            <h2>Recent activity</h2>
            <p>Latest audited tenant actions</p>
          </header>
          <ul class="pw-list">
            @for (row of auditRows(); track row.id) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>{{ row.action }}</strong>
                  <span>
                    {{ row.createdAt | date: 'medium' }} ·
                    {{ row.resource || 'n/a' }}
                  </span>
                </div>
              </li>
            }
          </ul>
        </article>
      }
    </div>
  `,
})
export class HomeComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly auth = inject(AuthService);
  readonly branchContext = inject(BranchContextService);
  readonly classCount = signal(0);
  readonly classesLoaded = signal(false);
  readonly studentReport = signal<StudentReport | null>(null);
  readonly staffReport = signal<StaffReport | null>(null);
  readonly attendance = signal<AttendanceEvent[]>([]);
  readonly attendanceLoaded = signal(false);
  readonly feeInvoices = signal<FeeInvoice[]>([]);
  readonly feesLoaded = signal(false);
  readonly auditRows = signal<AuditRow[]>([]);
  readonly todayLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  readonly campusBranches = signal<BranchSummary[]>([]);

  readonly campusMapPins = computed((): LocationMapPin[] => {
    const branches = this.campusBranches().length
      ? this.campusBranches()
      : this.branchContext.branches();
    const counts = new Map(
      (this.studentReport()?.byBranch ?? []).map((row) => [row.branchName.toLowerCase(), row.count]),
    );
    const pins: LocationMapPin[] = [];
    for (const branch of branches) {
      const geo =
        branch.latitude != null && branch.longitude != null
          ? { latitude: branch.latitude, longitude: branch.longitude }
          : coordsForCity(branch.city);
      if (!geo) {
        continue;
      }
      const count = counts.get(branch.name.toLowerCase());
      pins.push({
        id: branch.id,
        label: branch.name,
        latitude: geo.latitude,
        longitude: geo.longitude,
        count,
        detail: count != null ? `${count} students` : branch.city || 'Campus',
      });
    }
    return pins;
  });

  readonly statusBars = computed(() => {
    const byStatus = this.studentReport()?.byStatus;
    if (!byStatus) {
      return [];
    }
    const entries = Object.entries(byStatus).filter(([, count]) => count > 0);
    const max = Math.max(...entries.map(([, count]) => count), 1);
    return entries
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({
        name: name.replace(/_/g, ' '),
        count,
        pct: Math.round((count / max) * 100),
      }));
  });

  readonly alerts = computed(() => {
    const items: HomeAlert[] = [];
    const openAdmissions = this.studentReport()?.openAdmissions ?? 0;
    if (
      openAdmissions > 0 &&
      (this.auth.hasPermission('students.admissions.view') || this.auth.hasPermission('students.admissions.manage'))
    ) {
      items.push({
        message: `Review ${openAdmissions} open admission${openAdmissions === 1 ? '' : 's'}`,
        route: '/people',
      });
    }
    const unpaid = this.unpaidInvoiceCount();
    if (unpaid > 0 && this.auth.hasPermission('fees.invoices.view')) {
      items.push({
        message: `Follow up on ${unpaid} unpaid invoice${unpaid === 1 ? '' : 's'}`,
        route: '/operations',
        queryParams: { tab: 'fees' },
      });
    }
    if (this.attendanceLoaded() && this.attendance().length > 0 && this.attendanceRate() < 90) {
      if (
        this.auth.hasPermission('attendance.records.view') ||
        this.auth.hasPermission('attendance.students.record')
      ) {
        items.push({
          message: `Attendance at ${this.attendanceRate()}% — review records`,
          route: '/operations',
          queryParams: { tab: 'attendance' },
        });
      }
    }
    if (
      this.classesLoaded() &&
      this.classCount() === 0 &&
      (this.auth.hasPermission('academics.classes.view') || this.auth.hasPermission('academics.classes.manage'))
    ) {
      items.push({
        message: 'Set up class groups in academics',
        route: '/academics',
      });
    }
    return items;
  });

  get greeting() {
    const hour = new Date().getHours();
    const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const first = this.auth.user()?.displayName?.trim().split(/\s+/)[0];
    return first ? `${part}, ${first}` : part;
  }

  get campusSubtitle() {
    const branch = this.branchContext.selected()?.name;
    return branch
      ? `Here's what's happening at ${branch} today.`
      : 'Live operational counts for this school.';
  }

  formatCount(value?: number | null) {
    if (value == null) {
      return '—';
    }
    return new Intl.NumberFormat('en-NG').format(value);
  }

  formatMoney(amountMinor: number) {
    if (!amountMinor) {
      return '—';
    }
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      maximumFractionDigits: 1,
      notation: amountMinor >= 100_000_00 ? 'compact' : 'standard',
    }).format(amountMinor / 100);
  }

  canViewAudit() {
    return this.auth.hasPermission('settings.values.view');
  }

  sixthKpiLabel() {
    const openAdmissions = this.studentReport()?.openAdmissions;
    if (openAdmissions != null && this.auth.hasPermission('students.reports.export')) {
      return 'Open admissions';
    }
    if (this.feesLoaded()) {
      return 'Unpaid fees';
    }
    return 'Pipeline';
  }

  sixthKpiValue() {
    const openAdmissions = this.studentReport()?.openAdmissions;
    if (openAdmissions != null && this.auth.hasPermission('students.reports.export')) {
      return this.formatCount(openAdmissions);
    }
    if (this.feesLoaded()) {
      return this.formatCount(this.unpaidInvoiceCount());
    }
    return '—';
  }

  sixthKpiHint() {
    const openAdmissions = this.studentReport()?.openAdmissions;
    if (openAdmissions != null && this.auth.hasPermission('students.reports.export')) {
      return 'Applications in progress';
    }
    if (this.feesLoaded()) {
      return 'Open or partial invoices';
    }
    return 'Admissions or fees';
  }

  paidFeesMinor() {
    return this.feeInvoices()
      .filter((invoice) => invoice.status === 'paid')
      .reduce((sum, invoice) => sum + (invoice.amountMinor || 0), 0);
  }

  unpaidInvoiceCount() {
    return this.feeInvoices().filter((invoice) => invoice.status !== 'paid' && invoice.status !== 'void').length;
  }

  feeHealthRows() {
    const invoices = this.feeInvoices();
    const buckets = [
      { label: 'Paid', match: (status: string) => status === 'paid' },
      {
        label: 'Open',
        match: (status: string) => status === 'open' || status === 'partial',
      },
      { label: 'Void', match: (status: string) => status === 'void' },
    ];
    const rows = buckets.map((bucket) => {
      const matched = invoices.filter((invoice) => bucket.match(invoice.status));
      const amountMinor = matched.reduce((sum, invoice) => sum + (invoice.amountMinor || 0), 0);
      return { label: bucket.label, count: matched.length, amountMinor };
    });
    const maxAmount = Math.max(...rows.map((row) => row.amountMinor), 1);
    return rows.map((row) => ({
      ...row,
      pct: Math.round((row.amountMinor / maxAmount) * 100),
    }));
  }

  attendancePresent() {
    return this.attendance().filter((e) => e.eventType === 'check_in').length;
  }

  attendanceLate() {
    return this.attendance().filter((e) => e.eventType === 'late').length;
  }

  attendanceAbsent() {
    return this.attendance().filter((e) => e.eventType === 'absent').length;
  }

  attendanceRate() {
    const total = this.attendance().length;
    if (!total) {
      return 0;
    }
    const present = this.attendancePresent() + this.attendanceLate();
    return Math.round((present / total) * 1000) / 10;
  }

  ngOnInit() {
    void this.branchContext.ensureLoaded();
    if (this.auth.hasPermission('organization.branches.view')) {
      this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
        next: (rows) => this.campusBranches.set(rows),
        error: () => undefined,
      });
    }
    if (this.auth.hasPermission('academics.classes.view')) {
      this.http.get<ClassSummary[]>(`${API_BASE}/tenant/academics/classes`).subscribe({
        next: (rows) => {
          this.classCount.set(rows.length);
          this.classesLoaded.set(true);
        },
        error: () => this.classesLoaded.set(true),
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
    if (this.auth.hasPermission('attendance.records.view')) {
      this.http.get<AttendanceEvent[]>(`${API_BASE}/tenant/attendance/events`).subscribe({
        next: (rows) => {
          this.attendance.set(rows);
          this.attendanceLoaded.set(true);
        },
        error: () => this.attendanceLoaded.set(true),
      });
    }
    if (this.auth.hasPermission('fees.invoices.view')) {
      const branchId = this.branchContext.branchId();
      this.http
        .get<FeeInvoice[]>(`${API_BASE}/tenant/fees/invoices`, {
          params: branchId ? { branchId } : {},
        })
        .subscribe({
          next: (rows) => {
            this.feeInvoices.set(rows);
            this.feesLoaded.set(true);
          },
          error: () => this.feesLoaded.set(true),
        });
    }
    if (this.canViewAudit()) {
      this.http.get<AuditRow[]>(`${API_BASE}/tenant/audit`, { params: { limit: '8' } }).subscribe({
        next: (rows) => this.auditRows.set(rows.slice(0, 8)),
        error: () => this.auditRows.set([]),
      });
    }
  }
}