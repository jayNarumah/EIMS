import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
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
  byGender?: Record<string, number>;
  byDisability?: Record<string, number>;
  studentsWithDisability?: number;
}

interface StaffReport {
  totalStaff: number;
  roleAssignmentCount: number;
  byGender?: Record<string, number>;
  byDisability?: Record<string, number>;
  staffWithDisability?: number;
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

interface ReportCatalogItem {
  key: string;
  title: string;
  description: string;
  category: string;
}

interface LearningSnapshot {
  papers: number | null;
  courses: number | null;
  results: number | null;
  loaded: boolean;
}

@Component({
  selector: 'pw-home',
  standalone: true,
  imports: [IconComponent, LocationsMapComponent, PageHeaderComponent, RouterLink, DatePipe],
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
      a.pw-metric.pw-metric-link {
        text-decoration: none;
        color: inherit;
        cursor: pointer;
      }
      .pw-home-expand {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.85rem;
        align-items: stretch;
      }
      @media (max-width: 960px) {
        .pw-home-expand {
          grid-template-columns: 1fr;
        }
      }
      .pw-home-expand > .pw-panel {
        height: 100%;
        display: flex;
        flex-direction: column;
        box-shadow: none;
      }
      .pw-home-stat-pair {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.65rem;
        margin-top: 0.35rem;
      }
      .pw-home-stat {
        padding: 0.75rem 0.85rem;
        border-radius: var(--pw-radius-control, 0.625rem);
        border: 1px solid var(--pw-separator);
        background: var(--pw-fill);
      }
      .pw-home-stat span {
        display: block;
        font-size: 0.72rem;
        font-weight: 600;
        color: var(--pw-secondary);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .pw-home-stat strong {
        display: block;
        margin-top: 0.25rem;
        font-family: var(--pw-font-display);
        font-size: 1.35rem;
        font-weight: 700;
        color: var(--pw-label);
        font-variant-numeric: tabular-nums;
      }
      .pw-home-learning-counts {
        display: flex;
        flex-wrap: wrap;
        gap: 0.65rem 1.25rem;
        margin-top: 0.35rem;
        font-size: 0.8125rem;
        color: var(--pw-secondary);
      }
      .pw-home-learning-counts strong {
        color: var(--pw-label);
        font-variant-numeric: tabular-nums;
      }
      .pw-home-report-launch {
        list-style: none;
        margin: 0.35rem 0 0;
        padding: 0;
        display: grid;
        gap: 0.5rem;
      }
      .pw-home-report-launch a {
        display: block;
        padding: 0.65rem 0.85rem;
        border-radius: var(--pw-radius-control, 0.625rem);
        border: 1px solid var(--pw-separator);
        background: var(--pw-fill);
        text-decoration: none;
        color: var(--pw-label);
        font-size: 0.8125rem;
        font-weight: 600;
      }
      .pw-home-report-launch a span {
        display: block;
        margin-top: 0.2rem;
        font-size: 0.75rem;
        font-weight: 500;
        color: var(--pw-tertiary);
      }
      .pw-home-report-launch a:hover {
        border-color: color-mix(in srgb, var(--pw-accent) 28%, var(--pw-separator));
        background: color-mix(in srgb, var(--pw-accent) 6%, var(--pw-elevated));
      }
      .pw-home-cta-row {
        margin-top: 0.75rem;
      }
    `,
  ],
  template: `
    <div class="pw-page">
      <section class="pw-portal-hero" aria-label="Welcome">
        <div class="pw-portal-hero-copy">
          <p class="pw-portal-hero-kicker">
            School portal
            @if (branchContext.selected()?.name; as campus) {
              · {{ campus }}
            }
          </p>
          <h1>{{ greeting }}</h1>
          <p>{{ campusSubtitle || 'Live campus operations for today.' }}</p>
        </div>
        <div class="pw-portal-hero-meta">
          <span class="pw-portal-chip">{{ todayLabel }}</span>
          @if (studentReport()?.totalStudents != null) {
            <span class="pw-portal-chip">{{ formatCount(studentReport()!.totalStudents) }} students</span>
          }
          @if (staffReport()?.totalStaff != null) {
            <span class="pw-portal-chip">{{ formatCount(staffReport()!.totalStaff) }} staff</span>
          }
        </div>
      </section>

      <pw-page-header
        title="Dashboard"
        [subtitle]="campusSubtitle || 'Live campus operations for today.'"
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Dashboard' }
        ]"
      />

      <section class="pw-kpi-grid" aria-label="Key metrics">
        @if (canLinkStudents()) {
          <a class="pw-kpi" routerLink="/people" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="people" /></span>
            <div class="pw-kpi-copy">
              <span>Students</span>
              <strong>{{ formatCount(studentReport()?.totalStudents) }}</strong>
            </div>
          </a>
        } @else {
          <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="people" /></span>
            <div class="pw-kpi-copy">
              <span>Students</span>
              <strong>{{ formatCount(studentReport()?.totalStudents) }}</strong>
            </div>
          </article>
        }
        @if (canLinkStudents()) {
          <a class="pw-kpi" routerLink="/people" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="search" /></span>
            <div class="pw-kpi-copy">
              <span>Admissions</span>
              <strong>{{ formatCount(studentReport()?.openAdmissions) }}</strong>
            </div>
          </a>
        } @else {
          <article class="pw-kpi" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="search" /></span>
            <div class="pw-kpi-copy">
              <span>Admissions</span>
              <strong>{{ formatCount(studentReport()?.openAdmissions) }}</strong>
            </div>
          </article>
        }
        @if (canLinkFees()) {
          <a class="pw-kpi" routerLink="/fees" data-tone="amber">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="card" /></span>
            <div class="pw-kpi-copy">
              <span>Open invoices</span>
              <strong>{{ formatCount(unpaidInvoiceCount()) }}</strong>
            </div>
          </a>
        } @else {
          <article class="pw-kpi" data-tone="amber">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="card" /></span>
            <div class="pw-kpi-copy">
              <span>Open invoices</span>
              <strong>{{ feesLoaded() ? formatCount(unpaidInvoiceCount()) : '—' }}</strong>
            </div>
          </article>
        }
        @if (canLinkAttendance()) {
          <a class="pw-kpi" routerLink="/attendance" data-tone="violet">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
            <div class="pw-kpi-copy">
              <span>Attendance</span>
              <strong>{{ attendanceLoaded() ? attendanceRate() + '%' : '—' }}</strong>
            </div>
          </a>
        } @else {
          <article class="pw-kpi" data-tone="violet">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
            <div class="pw-kpi-copy">
              <span>Attendance</span>
              <strong>{{ attendanceLoaded() ? attendanceRate() + '%' : '—' }}</strong>
            </div>
          </article>
        }
      </section>

      <section class="pw-dash-main" aria-label="Operations overview">
        <article class="pw-panel pw-overview-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Campus operations overview</h2>
              <p>Enrolment, attendance, fees and learning in one queue</p>
            </div>
          </header>
          <div class="pw-overview-stats">
            <div>
              <span>Students</span>
              <strong>{{ formatCount(studentReport()?.totalStudents) }}</strong>
              <em>{{ studentShareLabel() }}</em>
            </div>
            <div>
              <span>Staff</span>
              <strong>{{ formatCount(staffReport()?.totalStaff) }}</strong>
              <em>{{ staffReport()?.roleAssignmentCount ?? 0 }} assignments</em>
            </div>
            <div>
              <span>Open work</span>
              <strong>{{ formatCount((studentReport()?.openAdmissions ?? 0) + unpaidInvoiceCount()) }}</strong>
              <em>Admissions + invoices</em>
            </div>
            <div>
              <span>Learning</span>
              <strong>{{ formatCount(learning().results) }}</strong>
              <em>{{ formatCount(learning().papers) }} papers</em>
            </div>
          </div>
          <ul class="pw-pipeline">
            @for (row of pipelineRows(); track row.label) {
              <li [attr.data-tone]="row.tone">
                <span>{{ row.label }}</span>
                <div class="pw-pipeline-track">
                  <div class="pw-pipeline-bar" [style.width.%]="row.pct"></div>
                </div>
                <strong>{{ row.detail }}</strong>
              </li>
            }
          </ul>
        </article>

        <article class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Quick actions</h2>
              <p>Daily school operations</p>
            </div>
          </header>
          <div class="pw-qa-grid">
            @for (action of quickActions(); track action.label) {
              <a class="pw-qa" [attr.data-tone]="action.tone" [routerLink]="action.route" [queryParams]="action.queryParams">
                <span class="pw-qa-icon" aria-hidden="true"><pw-icon [name]="action.icon" /></span>
                <strong>{{ action.label }}</strong>
              </a>
            } @empty {
              <p class="pw-hint">No actions available for this account.</p>
            }
          </div>
        </article>
      </section>

      <section class="pw-dash-secondary" aria-label="Status, mix, and alerts">
        <article class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Fee collection</h2>
              <p>Paid versus open invoices</p>
            </div>
          </header>
          @if (feesLoaded() && feeInvoices().length) {
            <div class="pw-value-stack">
              @for (row of feeHealthRows(); track row.label) {
                <div>
                  <span>{{ row.label }}</span>
                  <strong>{{ row.count }} ({{ row.pct }}%)</strong>
                </div>
              }
            </div>
          } @else {
            <p class="pw-hint">Issue invoices to see collection portions.</p>
          }
        </article>
        <article class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Student status</h2>
              <p>Enrolment mix on this campus</p>
            </div>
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
            <p class="pw-hint">Enrol students to see status mix.</p>
          }
        </article>
        <article class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Operational alerts</h2>
              <p>Live gaps from current data</p>
            </div>
            <span class="pw-pill" data-tone="positive">Live</span>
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
            <p class="pw-hint">No attendance events yet for this campus.</p>
            @if (canLinkAttendance()) {
              <div class="pw-home-cta-row">
                <a class="pw-button pw-button-secondary" routerLink="/attendance">
                  Record Attendance
                </a>
              </div>
            }
          }
        </article>
      </section>

      @if (canShowInclusion() || canShowGender() || canShowLearning() || quickReports().length) {
        <section class="pw-home-expand" aria-label="Inclusion, learning, and reports">
          @if (canShowInclusion()) {
            <article class="pw-panel">
              <header class="pw-panel-head">
                <h2>Inclusion</h2>
                <p>Recorded disability support needs</p>
              </header>
              <div class="pw-home-stat-pair">
                @if (canShowStudentInclusion()) {
                  <div class="pw-home-stat">
                    <span>Students</span>
                    <strong>{{ formatCount(studentReport()?.studentsWithDisability) }}</strong>
                  </div>
                }
                @if (canShowStaffInclusion()) {
                  <div class="pw-home-stat">
                    <span>Staff</span>
                    <strong>{{ formatCount(staffReport()?.staffWithDisability) }}</strong>
                  </div>
                }
              </div>
              @if (canLinkReports()) {
                <div class="pw-home-cta-row">
                  <a
                    class="pw-button pw-button-secondary"
                    routerLink="/reports"
                    [queryParams]="{ report: 'school.students.summary' }"
                  >
                    Student summary report
                  </a>
                </div>
              }
            </article>
          }

          @if (canShowGender()) {
            <article class="pw-panel">
              <header class="pw-panel-head">
                <h2>Gender mix</h2>
                <p>Active students by gender</p>
              </header>
              @if (genderBars().length) {
                <div class="pw-home-bars">
                  @for (row of genderBars(); track row.name) {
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
                <p class="pw-hint">Complete student profiles to see gender distribution.</p>
              }
            </article>
          }

          @if (canShowLearning()) {
            <article class="pw-panel">
              <header class="pw-panel-head">
                <h2>Learning snapshot</h2>
                <p>Exams and LMS activity this campus</p>
              </header>
              @if (learning().loaded) {
                <div class="pw-home-learning-counts">
                  @if (learning().papers != null) {
                    <span><strong>{{ formatCount(learning().papers) }}</strong> exam papers</span>
                  }
                  @if (learning().results != null) {
                    <span><strong>{{ formatCount(learning().results) }}</strong> results</span>
                  }
                  @if (learning().courses != null) {
                    <span><strong>{{ formatCount(learning().courses) }}</strong> courses</span>
                  }
                </div>
                @if (
                  learning().papers === 0 &&
                  learning().results === 0 &&
                  learning().courses === 0
                ) {
                  <p class="pw-hint">Create papers or courses to populate learning metrics.</p>
                }
                <div class="pw-home-cta-row">
                  <a class="pw-button pw-button-secondary" routerLink="/learning">Open learning</a>
                </div>
              } @else {
                <p class="pw-hint">Select a campus to load learning counts.</p>
              }
            </article>
          }

          @if (quickReports().length) {
            <article class="pw-panel">
              <header class="pw-panel-head">
                <h2>Quick reports</h2>
                <p>Jump into the reporting catalog</p>
              </header>
              <ul class="pw-home-report-launch">
                @for (item of quickReports(); track item.key) {
                  <li>
                    <a [routerLink]="['/reports']" [queryParams]="{ report: item.key }">
                      {{ item.title }}
                      <span>{{ item.category }} · {{ item.description }}</span>
                    </a>
                  </li>
                }
              </ul>
              <div class="pw-home-cta-row">
                <a class="pw-button pw-button-secondary" routerLink="/reports">All reports</a>
              </div>
            </article>
          }
        </section>
      }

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

  constructor() {
    effect(() => {
      const branchId = this.branchContext.branchId();
      if (branchId && this.canShowLearning()) {
        this.loadLearningSnapshot();
      }
    });
  }
  readonly classCount = signal(0);
  readonly classesLoaded = signal(false);
  readonly studentReport = signal<StudentReport | null>(null);
  readonly staffReport = signal<StaffReport | null>(null);
  readonly attendance = signal<AttendanceEvent[]>([]);
  readonly attendanceLoaded = signal(false);
  readonly feeInvoices = signal<FeeInvoice[]>([]);
  readonly feesLoaded = signal(false);
  readonly auditRows = signal<AuditRow[]>([]);
  readonly reportCatalog = signal<ReportCatalogItem[]>([]);
  readonly learning = signal<LearningSnapshot>({
    papers: null,
    courses: null,
    results: null,
    loaded: false,
  });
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

  readonly statusBars = computed(() => this.barEntries(this.studentReport()?.byStatus));

  readonly genderBars = computed(() => {
    const entries = this.barEntries(this.studentReport()?.byGender);
    return entries.map((row) => ({
      ...row,
      name: this.formatGenderLabel(row.name),
    }));
  });

  readonly quickReports = computed(() =>
    this.reportCatalog()
      .filter((item) => item.key.startsWith('school.'))
      .slice(0, 4),
  );

  readonly pipelineRows = computed(() => {
    const invoices = this.feeInvoices();
    const paid = invoices.filter((row) => row.status === 'paid').length;
    const feePct = invoices.length ? Math.round((paid / invoices.length) * 100) : 0;
    const present = this.attendanceRate();
    const openAdmissions = this.studentReport()?.openAdmissions ?? 0;
    const students = this.studentReport()?.totalStudents ?? 0;
    const admissionPct = students ? Math.min(100, Math.round((openAdmissions / Math.max(students, 1)) * 100)) : 0;
    return [
      {
        label: 'Attendance (present vs recorded)',
        pct: present,
        detail: `Present ${present}%`,
        tone: present >= 90 ? '' : 'amber',
      },
      {
        label: 'Fee health (paid vs issued)',
        pct: feePct,
        detail: `Paid ${paid} | Open ${this.unpaidInvoiceCount()}`,
        tone: 'sky',
      },
      {
        label: 'Admission queue',
        pct: admissionPct || (openAdmissions ? 8 : 0),
        detail: `Open ${openAdmissions}`,
        tone: 'violet',
      },
    ];
  });

  readonly quickActions = computed(() => {
    const items: Array<{
      label: string;
      route: string;
      tone: string;
      icon: 'people' | 'chart' | 'card' | 'book' | 'building' | 'search';
      queryParams?: Record<string, string>;
    }> = [];
    if (this.canLinkStudents()) {
      items.push({ label: 'Students', route: '/people', tone: 'green', icon: 'people' });
    }
    if (this.auth.hasPermission('students.admissions.manage') || this.auth.hasPermission('students.admissions.view')) {
      items.push({ label: 'Admissions', route: '/people', tone: 'violet', icon: 'search' });
    }
    if (this.canLinkAttendance()) {
      items.push({ label: 'Attendance', route: '/attendance', tone: 'sky', icon: 'chart' });
    }
    if (this.canLinkFees()) {
      items.push({ label: 'Fees', route: '/fees', tone: 'amber', icon: 'card' });
    }
    if (this.canShowLearning()) {
      items.push({ label: 'Learning', route: '/learning', tone: 'indigo', icon: 'book' });
    }
    if (
      this.auth.hasPermission('ops.hostel.view') ||
      this.auth.hasPermission('ops.inventory.view') ||
      this.auth.hasPermission('ops.transport.view')
    ) {
      items.push({
        label: this.auth.hasPermission('ops.hostel.view') ? 'Campus' : 'Operations',
        route: this.auth.hasPermission('ops.hostel.view') ? '/campus' : '/operations',
        tone: 'rose',
        icon: 'building',
      });
    }
    return items.slice(0, 6);
  });

  studentShareLabel() {
    const bars = this.statusBars();
    const active = bars.find((row) => /active/i.test(row.name));
    if (!active) {
      return 'Directory total';
    }
    return `${active.pct}% active`;
  }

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
        route: '/fees',
        queryParams: { section: 'invoices' },
      });
    }
    if (this.attendanceLoaded() && this.attendance().length > 0 && this.attendanceRate() < 90) {
      if (
        this.auth.hasPermission('attendance.records.view') ||
        this.auth.hasPermission('attendance.students.record')
      ) {
        items.push({
          message: `Attendance at ${this.attendanceRate()}% — review records`,
          route: '/attendance',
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
      maximumFractionDigits: 0,
      minimumFractionDigits: 0,
    }).format(Math.round(amountMinor / 100));
  }

  canViewAudit() {
    return this.auth.hasPermission('settings.values.view');
  }

  canLinkStudents() {
    return (
      this.auth.hasPermission('students.records.view') || this.auth.hasPermission('students.admissions.view')
    );
  }

  canLinkStaff() {
    return this.auth.hasPermission('hr.staff.view');
  }

  canLinkClasses() {
    return (
      this.auth.hasPermission('academics.classes.view') || this.auth.hasPermission('academics.classes.manage')
    );
  }

  canLinkFees() {
    return this.auth.hasPermission('fees.invoices.view');
  }

  canLinkAttendance() {
    return (
      this.auth.hasPermission('attendance.records.view') ||
      this.auth.hasPermission('attendance.students.record')
    );
  }

  canLinkReports() {
    return this.auth.hasPermission('reports.catalog.view') || this.auth.hasPermission('reports.run');
  }

  canShowStudentInclusion() {
    return this.auth.hasPermission('students.reports.export') && this.studentReport() != null;
  }

  canShowStaffInclusion() {
    return this.auth.hasPermission('hr.reports.export') && this.staffReport() != null;
  }

  canShowInclusion() {
    return this.canShowStudentInclusion() || this.canShowStaffInclusion();
  }

  canShowGender() {
    return this.auth.hasPermission('students.reports.export');
  }

  canShowLearning() {
    return (
      this.auth.hasPermission('exams.results.view') ||
      this.auth.hasPermission('exams.papers.view') ||
      this.auth.hasPermission('lms.courses.view')
    );
  }

  barEntries(byKey?: Record<string, number>) {
    if (!byKey) {
      return [];
    }
    const entries = Object.entries(byKey).filter(([, count]) => count > 0);
    const max = Math.max(...entries.map(([, count]) => count), 1);
    return entries
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({
        name: name.replace(/_/g, ' '),
        count,
        pct: Math.round((count / max) * 100),
      }));
  }

  formatGenderLabel(raw: string) {
    const key = raw.trim().toLowerCase();
    if (key === 'm' || key === 'male') {
      return 'Male';
    }
    if (key === 'f' || key === 'female') {
      return 'Female';
    }
    if (!key || key === 'unknown' || key === 'unspecified') {
      return 'Not specified';
    }
    return raw.replace(/_/g, ' ').replace(/^./, (char) => char.toUpperCase());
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

  private loadLearningSnapshot() {
    const branchId = this.branchContext.branchId();
    if (!branchId) {
      this.learning.set({ papers: null, courses: null, results: null, loaded: false });
      return;
    }
    const params = { branchId };
    const next: LearningSnapshot = { papers: null, courses: null, results: null, loaded: true };
    let pending = 0;
    const done = () => {
      pending -= 1;
      if (pending <= 0) {
        this.learning.set(next);
      }
    };
    if (this.auth.hasPermission('exams.papers.view')) {
      pending += 1;
      this.http.get<unknown[]>(`${API_BASE}/tenant/exams/papers`, { params }).subscribe({
        next: (rows) => {
          next.papers = rows.length;
          done();
        },
        error: () => {
          next.papers = 0;
          done();
        },
      });
    }
    if (
      this.auth.hasPermission('exams.results.view') ||
      this.auth.hasPermission('exams.results.manage')
    ) {
      pending += 1;
      this.http.get<unknown[]>(`${API_BASE}/tenant/exams/results`, { params }).subscribe({
        next: (rows) => {
          next.results = rows.length;
          done();
        },
        error: () => {
          next.results = 0;
          done();
        },
      });
    }
    if (this.auth.hasPermission('lms.courses.view')) {
      pending += 1;
      this.http.get<unknown[]>(`${API_BASE}/tenant/lms/courses`, { params }).subscribe({
        next: (rows) => {
          next.courses = rows.length;
          done();
        },
        error: () => {
          next.courses = 0;
          done();
        },
      });
    }
    if (pending === 0) {
      this.learning.set(next);
    }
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
    if (this.canLinkReports()) {
      this.http.get<ReportCatalogItem[]>(`${API_BASE}/tenant/reports/catalog`).subscribe({
        next: (items) => this.reportCatalog.set(items),
        error: () => this.reportCatalog.set([]),
      });
    }
  }
}