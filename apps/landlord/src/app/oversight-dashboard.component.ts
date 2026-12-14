import { DecimalPipe } from '@angular/common';
import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import {
  CountMapComponent,
  IconComponent,
  ModalComponent,
  PageHeaderComponent,
  SkeletonComponent,
  type CountMapPoint,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface CreatableChildKind {
  agencyKind: 'state_moe' | 'ubec' | 'subeb' | 'lgea';
  label: string;
  hierarchyRank: number;
  codeHint: string;
  jurisdictionHint: string;
}

interface OversightOrg {
  id: string;
  code: string;
  name: string;
  jurisdictionCode: string | null;
  programmeCode?: string | null;
  orgType?: string;
  parentOrganisationId?: string | null;
  hierarchyRank?: number;
  agencyKind?: string;
  agencyKindLabel?: string;
  directMember?: boolean;
  immediateChild?: boolean;
  creatableChildKinds?: CreatableChildKind[];
}

interface OversightOfficer {
  platformUserId: string;
  email: string;
  displayName: string;
  status: string;
  createdAt: string;
}

interface DashboardSchoolRow {
  schoolId: string;
  schoolSlug: string;
  schoolName: string;
  jurisdictionCode?: string | null;
  schoolType?: string | null;
  students: number;
  staff: number;
  branches: number;
  classes: number;
  enrollments?: number;
  attendanceEvents: number;
  attendancePresent?: number;
  attendanceLate?: number;
  attendanceAbsent?: number;
  presentRate: number;
  feeCollectionRate?: number;
  examResults: number;
  examLocked?: number;
  lmsCourses?: number;
  lmsAssignments?: number;
}

interface JurisdictionRollup {
  code: string;
  name: string;
  schools: number;
  students: number;
  staff: number;
}

interface SchoolTypeRollup {
  code: string;
  name: string;
  schools: number;
  students: number;
  staff: number;
}

interface OversightDashboard {
  orgType: 'government' | 'ngo';
  generatedAt: string;
  organisations: OversightOrg[];
  metrics: {
    schools: number;
    students: number;
    staff: number;
    branches: number;
    classes: number;
    enrollments: number;
    attendanceEvents: number;
    attendancePresent: number;
    attendanceLate?: number;
    attendanceAbsent?: number;
    examResults: number;
    examLocked?: number;
    lmsCourses: number;
    lmsAssignments?: number;
    governmentSchools?: number;
    privateSchools?: number;
    presentRate: number;
    lateRate?: number;
    absentRate?: number;
    feeCollectionRate?: number;
    pupilTeacherRatio?: number | null;
    avgStudentsPerSchool?: number | null;
    studentsWithDisability?: number;
    staffWithDisability?: number;
  };
  bySchool: DashboardSchoolRow[];
  byJurisdiction?: JurisdictionRollup[];
  bySchoolType?: SchoolTypeRollup[];
}

const SCHOOL_TYPE_LABELS: Record<string, string> = {
  government: 'Government',
  private: 'Private',
  faith_based: 'Faith-based',
  community: 'Community',
  other: 'Other',
};

/** Fallback plane anchors when a jurisdiction is outside the Zamfara LGA set. */
const JURISDICTION_MAP_ANCHORS: Record<string, { x: number; y: number }> = {
  NG: { x: 78, y: 18 },
  'NG-ZA': { x: 50, y: 52 },
  'NG-ZA-GUS': { x: 58, y: 58 },
  'NG-ZA-KNM': { x: 54, y: 28 },
  'NG-ZA-TMF': { x: 28, y: 36 },
  unknown: { x: 70, y: 72 },
};

@Component({
  selector: 'pw-oversight-dashboard',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    IconComponent,
    SkeletonComponent,
    CountMapComponent,
    ModalComponent,
    RouterLink,
    DecimalPipe,
  ],
  styles: [
    `
      .pw-oversight-kpis .pw-kpi-copy em {
        display: block;
      }

      .pw-hierarchy-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
        margin-top: 0.65rem;
      }

      .pw-hierarchy-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 0.75rem;
      }

      .pw-hierarchy-list > li {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 0.75rem 1rem;
        padding: 0.85rem 0.95rem;
        border: 1px solid var(--pw-separator);
        border-radius: var(--pw-radius-control, 0.625rem);
        background: var(--pw-fill);
      }

      .pw-hierarchy-list strong {
        display: block;
        color: var(--pw-label);
      }

      .pw-hierarchy-list span {
        display: block;
        margin-top: 0.2rem;
        font-size: 0.78rem;
        color: var(--pw-secondary);
      }

      .pw-dash-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.65rem;
        align-items: flex-end;
      }

      .pw-scope-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 0.5rem 0.85rem;
        margin: 0;
        padding: 0.75rem 1rem;
        border-radius: var(--pw-radius-panel, 0.75rem);
        background: var(--pw-elevated);
        border: 1px solid var(--pw-separator);
      }
      .pw-scope-meta > .label {
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--pw-tertiary);
      }
      .pw-scope-meta .orgs {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.35rem 0.65rem;
        font-size: 0.8125rem;
        color: var(--pw-secondary);
      }
      .pw-scope-meta .orgs strong {
        color: var(--pw-label);
        font-weight: 650;
      }
      .pw-scope-meta .orgs .meta {
        color: var(--pw-tertiary);
      }

      .pw-map-panel,
      .pw-schools-panel,
      .pw-dash-secondary > .pw-panel {
        box-shadow: none;
      }

      .pw-oversight-donut {
        width: 132px;
        height: 132px;
        margin: 0.35rem auto 0;
        border-radius: 999px;
        display: grid;
        place-items: center;
        background: conic-gradient(
          var(--pw-accent) 0 var(--rate),
          var(--pw-fill) var(--rate) 100%
        );
      }
      .pw-oversight-donut-hole {
        width: 84px;
        height: 84px;
        border-radius: 999px;
        background: var(--pw-elevated);
        display: grid;
        place-items: center;
        text-align: center;
        font-size: 0.72rem;
        font-weight: 500;
        color: var(--pw-tertiary);
      }
      .pw-oversight-donut-hole strong {
        display: block;
        font-family: var(--pw-font-display);
        font-size: 1.35rem;
        font-weight: 700;
        letter-spacing: -0.03em;
        color: var(--pw-label);
        line-height: 1.1;
      }

      .pw-att-split {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.5rem;
        margin-top: 1rem;
      }
      .pw-att-split article {
        padding: 0.7rem 0.65rem;
        border-radius: 0.65rem;
        border: 1px solid var(--pw-separator);
        background: var(--pw-fill);
        text-align: center;
      }
      .pw-att-split span {
        display: block;
        font-size: 0.68rem;
        color: var(--pw-tertiary);
        text-transform: uppercase;
        letter-spacing: 0.04em;
        font-weight: 650;
      }
      .pw-att-split strong {
        display: block;
        margin-top: 0.2rem;
        font-size: 1.05rem;
        font-weight: 700;
        color: var(--pw-label);
        font-variant-numeric: tabular-nums;
      }
      .pw-att-split em {
        font-style: normal;
        font-size: 0.72rem;
        color: var(--pw-secondary);
      }

      .pw-fee-progress {
        margin-top: 1rem;
        display: grid;
        gap: 0.4rem;
      }
      .pw-fee-progress header {
        display: flex;
        justify-content: space-between;
        font-size: 0.75rem;
        font-weight: 550;
        color: var(--pw-tertiary);
      }
      .pw-oversight-bar-track {
        height: 0.4rem;
        border-radius: 999px;
        background: var(--pw-fill);
        overflow: hidden;
        border: 1px solid var(--pw-separator);
      }
      .pw-oversight-bar-fill {
        height: 100%;
        border-radius: 999px;
        background: var(--pw-accent);
      }

      .pw-type-list {
        list-style: none;
        margin: 0.25rem 0 0;
        padding: 0;
        display: grid;
      }
      .pw-type-list li {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 0.75rem;
        align-items: center;
        font-size: 0.84rem;
        padding: 0.7rem 0;
        border-bottom: 1px solid var(--pw-separator);
      }
      .pw-type-list li:last-child {
        border-bottom: 0;
      }
      .pw-type-list .name {
        color: var(--pw-label);
        font-weight: 600;
      }
      .pw-type-list .detail {
        display: block;
        margin-top: 0.1rem;
        font-size: 0.75rem;
        font-weight: 500;
        color: var(--pw-tertiary);
      }
      .pw-type-list strong {
        color: var(--pw-label);
        font-variant-numeric: tabular-nums;
        font-weight: 700;
        white-space: nowrap;
      }

      .pw-stat-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.84rem;
      }
      .pw-stat-table th,
      .pw-stat-table td {
        text-align: left;
        padding: 0.7rem 0.55rem;
        border-bottom: 1px solid var(--pw-separator);
        vertical-align: middle;
      }
      .pw-stat-table tbody tr:last-child td {
        border-bottom: 0;
      }
      .pw-stat-table tbody tr:hover td {
        background: var(--pw-fill);
      }
      .pw-stat-table th {
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--pw-tertiary);
        border-bottom-color: color-mix(in srgb, var(--pw-separator) 70%, var(--pw-tertiary));
      }
      .pw-stat-table td.num,
      .pw-stat-table th.num {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .pw-school-name {
        color: var(--pw-label);
        font-weight: 650;
      }
      .pw-school-slug {
        color: var(--pw-tertiary);
        font-size: 0.74rem;
        margin-top: 0.1rem;
      }
      .pw-rate-pill {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 3.25rem;
        padding: 0.2rem 0.45rem;
        border-radius: 999px;
        font-size: 0.75rem;
        font-weight: 650;
        font-variant-numeric: tabular-nums;
        background: var(--pw-fill);
        color: var(--pw-secondary);
      }
      .pw-rate-pill[data-tone='good'] {
        background: var(--pw-positive-bg);
        color: var(--pw-positive-fg);
      }
      .pw-rate-pill[data-tone='warn'] {
        background: var(--pw-warning-bg);
        color: var(--pw-warning-fg);
      }
      .pw-rate-pill[data-tone='bad'] {
        background: var(--pw-danger-bg);
        color: var(--pw-danger);
      }
      .pw-table-scroll {
        overflow-x: auto;
        margin: 0 -0.15rem;
      }

      .pw-dash-secondary > .pw-panel {
        height: 100%;
        min-height: 0;
        box-sizing: border-box;
      }
    `,
  ],
  template: `
    <div class="pw-page">
      <section class="pw-portal-hero" aria-label="Welcome">
        <div class="pw-portal-hero-copy">
          <p class="pw-portal-hero-kicker">{{ brand }} · {{ audience === 'government' ? 'Government' : 'NGO' }} desk</p>
          <h1>{{ title }}</h1>
          <p>
            {{
              subtitle ||
                (audience === 'government'
                  ? 'Jurisdiction coverage, enrolment, attendance and learning signals across bound schools.'
                  : 'Programme coverage and school performance for your bound partners.')
            }}
          </p>
        </div>
        <div class="pw-portal-hero-meta">
          <span class="pw-portal-chip">{{ orgs().length }} bound {{ audience === 'government' ? 'orgs' : 'programmes' }}</span>
          @if (dashboard(); as board) {
            <span class="pw-portal-chip">{{ board.metrics.schools | number }} schools</span>
            <span class="pw-portal-chip">{{ board.metrics.students | number }} students</span>
          }
        </div>
      </section>

      <pw-page-header
        [crumbs]="breadcrumbCrumbs"
        title="Dashboard"
        subtitle="Filter the period, then export or generate a scoped report."
      >
        <div class="pw-dash-actions">
          <form class="pw-filter-inline" [formGroup]="filters" aria-label="Report period">
            <label class="pw-field">
              <span>From</span>
              <input type="date" formControlName="from" (change)="reloadDashboard()" />
            </label>
            <label class="pw-field">
              <span>To</span>
              <input type="date" formControlName="to" (change)="reloadDashboard()" />
            </label>
          </form>
          @if (primaryCreateAction(); as action) {
            <button
              type="button"
              class="pw-button pw-button-primary"
              (click)="openCreateChild(action.parent, action.child)"
            >
              Create {{ shortChildLabel(action.child) }}
            </button>
          }
          <a
            class="pw-button"
            [class.pw-button-primary]="!primaryCreateAction()"
            [class.pw-button-secondary]="!!primaryCreateAction()"
            [routerLink]="generateReportLink"
          >
            Generate report
          </a>
          @if (canExport()) {
            <button
              type="button"
              class="pw-button pw-button-secondary"
              [disabled]="exportingDashboard() || loadingDashboard() || !dashboard()"
              (click)="exportDashboard()"
            >
              {{ exportingDashboard() ? 'Exporting…' : 'Export CSV' }}
            </button>
          }
        </div>
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }
      @if (createNotice()) {
        <p class="pw-banner" role="status">{{ createNotice() }}</p>
      }

      <div
        class="pw-scope-meta"
        [attr.aria-label]="audience === 'government' ? 'Managed organisations' : 'Bound programmes'"
      >
        <span class="label">{{ audience === 'government' ? 'Jurisdiction' : 'Programme' }}</span>
        <div class="orgs">
          @for (org of orgs(); track org.id; let last = $last) {
            <strong>{{ org.name }}</strong>
            <span class="meta">
              {{ org.code }} ·
              {{ audience === 'government' ? org.jurisdictionCode || '—' : org.programmeCode || '—' }}
              @if (org.directMember === false) {
                · managed
              }
            </span>
            @if (!last) {
              <span class="meta" aria-hidden="true">·</span>
            }
          } @empty {
            <span class="meta">
              @if (audience === 'government') {
                No organisation bound to this account yet.
              } @else {
                No programme bound to this account yet.
              }
            </span>
          }
        </div>
      </div>

      @if (audience === 'government' && hierarchyManageRows().length) {
        <section class="pw-panel" aria-label="Immediate child agencies">
          <header class="pw-panel-head">
            <div>
              <h2>Your agency &amp; immediate children</h2>
              <p>
                Federal MoE creates State MoE · State MoE creates UBEC · UBEC creates SUBEB · SUBEB creates LGEA.
                Officer accounts are managed only on immediate children.
              </p>
            </div>
            @if (primaryCreateAction(); as action) {
              <button
                type="button"
                class="pw-button pw-button-primary"
                (click)="openCreateChild(action.parent, action.child)"
              >
                Create {{ shortChildLabel(action.child) }}
              </button>
            }
          </header>
          <ul class="pw-hierarchy-list">
            @for (org of hierarchyManageRows(); track org.id) {
              <li>
                <div>
                  <strong>{{ org.name }}</strong>
                  <span>
                    {{ org.agencyKindLabel || org.code }}
                    · {{ org.jurisdictionCode || '—' }}
                    · {{ org.directMember ? 'your agency' : 'immediate child' }}
                  </span>
                </div>
                <div class="pw-hierarchy-actions">
                  @if (org.directMember) {
                    @for (child of org.creatableChildKinds || []; track child.agencyKind) {
                      <button
                        type="button"
                        class="pw-button pw-button-primary"
                        (click)="openCreateChild(org, child)"
                      >
                        Create {{ shortChildLabel(child) }}
                      </button>
                    }
                    @if (!(org.creatableChildKinds?.length)) {
                      <span class="pw-hint" style="margin: 0">No further agency level to create here.</span>
                    }
                  }
                  @if (org.immediateChild) {
                    <button
                      type="button"
                      class="pw-button pw-button-secondary"
                      (click)="openOfficers(org)"
                    >
                      Officers
                    </button>
                    <button
                      type="button"
                      class="pw-button pw-button-secondary"
                      [disabled]="updatingOrgId() === org.id"
                      (click)="deactivateOrg(org)"
                    >
                      {{ updatingOrgId() === org.id ? 'Updating…' : 'Deactivate' }}
                    </button>
                  }
                </div>
              </li>
            }
          </ul>
        </section>
      }

      @if (loadingDashboard()) {
        <div [attr.aria-busy]="true">
          <pw-skeleton preset="dashboard" />
        </div>
      } @else if (dashboard()) {
        @if (dashboard(); as board) {
        <section class="pw-kpi-grid pw-oversight-kpis" aria-label="Summary">
          <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="building" /></span>
            <div class="pw-kpi-copy">
              <span>Schools</span>
              <strong>{{ board.metrics.schools | number }}</strong>
            </div>
          </article>
          <article class="pw-kpi" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="people" /></span>
            <div class="pw-kpi-copy">
              <span>Students</span>
              <strong>{{ board.metrics.students | number }}</strong>
            </div>
          </article>
          <article class="pw-kpi" data-tone="teal">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
            <div class="pw-kpi-copy">
              <span>Present rate</span>
              <strong>{{ board.metrics.presentRate }}%</strong>
            </div>
          </article>
          <article class="pw-kpi" data-tone="amber">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="card" /></span>
            <div class="pw-kpi-copy">
              <span>Collection</span>
              <strong>{{ board.metrics.feeCollectionRate ?? 0 }}%</strong>
            </div>
          </article>
        </section>

        <section class="pw-dash-main" aria-label="Oversight overview">
          <article class="pw-panel pw-overview-panel">
            <header class="pw-panel-head">
              <div>
                <h2>{{ audience === 'government' ? 'Jurisdiction overview' : 'Programme overview' }}</h2>
                <p>Coverage, attendance, collection and learning in scope</p>
              </div>
            </header>
            <div class="pw-overview-stats">
              <div>
                <span>Schools</span>
                <strong>{{ board.metrics.schools | number }}</strong>
                <em>{{ (board.metrics.governmentSchools || 0) | number }} gov · {{ (board.metrics.privateSchools || 0) | number }} private</em>
              </div>
              <div>
                <span>Students</span>
                <strong>{{ board.metrics.students | number }}</strong>
                <em>{{ board.metrics.enrollments | number }} enrolments</em>
              </div>
              <div>
                <span>Staff</span>
                <strong>{{ board.metrics.staff | number }}</strong>
                <em>PTR {{ board.metrics.pupilTeacherRatio ?? '—' }}</em>
              </div>
              <div>
                <span>Learning</span>
                <strong>{{ board.metrics.examResults | number }}</strong>
                <em>{{ (board.metrics.examLocked || 0) | number }} locked</em>
              </div>
            </div>
            <ul class="pw-pipeline">
              @for (row of pipelineRows(board); track row.label) {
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
                <p>{{ audience === 'government' ? 'Jurisdiction operations' : 'Programme operations' }}</p>
              </div>
            </header>
            <div class="pw-qa-grid">
              @for (action of quickActions(); track action.label) {
                <a class="pw-qa" [attr.data-tone]="action.tone" [routerLink]="action.route">
                  <span class="pw-qa-icon" aria-hidden="true"><pw-icon [name]="action.icon" /></span>
                  <strong>{{ action.label }}</strong>
                </a>
              }
            </div>
          </article>
        </section>

        <section class="pw-panel pw-map-panel" aria-label="Jurisdiction map">
          <header class="pw-panel-head">
            <div>
              <h2>{{ audience === 'government' ? 'Enrolment by LGA' : 'Enrolment by area' }}</h2>
              <p>
                {{
                  audience === 'government'
                    ? 'Student counts across local government areas in scope'
                    : 'Student counts by linked school jurisdictions'
                }}
              </p>
            </div>
            <span class="pw-pill">{{ jurisdictionMapPoints(board).length }} regions</span>
          </header>
          <pw-count-map
            [points]="jurisdictionMapPoints(board)"
            [ariaLabel]="audience === 'government' ? 'Choropleth of student counts by local area' : 'Map of student counts by area'"
            tone="green"
            countUnit="Enrolment"
            [rankTitle]="audience === 'government' ? 'Top LGAs' : 'Top areas'"
            [mapTitle]="audience === 'government' ? governmentMapTitle() : ''"
            [showZeros]="true"
            [mapVariant]="audience === 'government' ? 'zamfara' : 'plane'"
          />
        </section>

        <section class="pw-dash-secondary" aria-label="Operational detail">
          <section class="pw-panel">
            <header class="pw-panel-head">
              <div>
                <h2>Attendance</h2>
                <p>Present, late and absent in period</p>
              </div>
            </header>
            <div class="pw-oversight-donut" [style.--rate]="board.metrics.presentRate + '%'">
              <div class="pw-oversight-donut-hole">
                <strong>{{ board.metrics.presentRate }}%</strong>
                Present
              </div>
            </div>
            <div class="pw-att-split" aria-label="Attendance breakdown">
              <article>
                <span>Present</span>
                <strong>{{ board.metrics.attendancePresent | number }}</strong>
                <em>{{ board.metrics.presentRate }}%</em>
              </article>
              <article>
                <span>Late</span>
                <strong>{{ (board.metrics.attendanceLate || 0) | number }}</strong>
                <em>{{ board.metrics.lateRate || 0 }}%</em>
              </article>
              <article>
                <span>Absent</span>
                <strong>{{ (board.metrics.attendanceAbsent || 0) | number }}</strong>
                <em>{{ board.metrics.absentRate || 0 }}%</em>
              </article>
            </div>
          </section>

          <section class="pw-panel">
            <header class="pw-panel-head">
              <div>
                <h2>Fee collection</h2>
                <p>Operational rate only — no absolute amounts</p>
              </div>
            </header>
            <div class="pw-oversight-donut" [style.--rate]="(board.metrics.feeCollectionRate ?? 0) + '%'">
              <div class="pw-oversight-donut-hole">
                <strong>{{ board.metrics.feeCollectionRate ?? 0 }}%</strong>
                Collected
              </div>
            </div>
            <div class="pw-fee-progress">
              <header>
                <span>Scope collection health</span>
                <span>{{ board.metrics.feeCollectionRate ?? 0 }}%</span>
              </header>
              <div class="pw-oversight-bar-track">
                <div
                  class="pw-oversight-bar-fill"
                  [style.width.%]="board.metrics.feeCollectionRate ?? 0"
                ></div>
              </div>
              <p class="pw-hint">Absolute fee figures stay inside each school portal.</p>
            </div>
          </section>

          <section class="pw-panel">
            <header class="pw-panel-head">
              <div>
                <h2>Schools by type</h2>
                <p>Ownership mix in scope</p>
              </div>
            </header>
            @if (schoolTypeRows(board).length) {
              <ul class="pw-type-list">
                @for (row of schoolTypeRows(board); track row.code) {
                  <li>
                    <div>
                      <span class="name">{{ row.name }}</span>
                      <span class="detail">{{ row.schools | number }} schools · {{ row.staff | number }} staff</span>
                    </div>
                    <strong>{{ row.students | number }}</strong>
                  </li>
                }
              </ul>
            } @else {
              <p class="pw-hint">Types appear once schools are in scope.</p>
            }
          </section>
        </section>

        <section class="pw-panel pw-schools-panel" aria-label="Schools in scope">
          <header class="pw-panel-head">
            <div>
              <h2>Schools in scope</h2>
              <p>Enrolment, staffing and attendance by institution</p>
            </div>
            <span class="pw-pill">{{ board.bySchool.length }}</span>
          </header>
          @if (board.bySchool.length) {
            <div class="pw-table-scroll">
              <table class="pw-stat-table">
                <thead>
                  <tr>
                    <th>School</th>
                    <th>Type</th>
                    <th class="num">Students</th>
                    <th class="num">Staff</th>
                    <th class="num">Present</th>
                    <th class="num">Collection</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of board.bySchool; track row.schoolId) {
                    <tr>
                      <td>
                        <div class="pw-school-name">{{ row.schoolName }}</div>
                        <div class="pw-school-slug">{{ row.schoolSlug }}</div>
                      </td>
                      <td>{{ schoolTypeLabel(row.schoolType) }}</td>
                      <td class="num">{{ row.students | number }}</td>
                      <td class="num">{{ row.staff | number }}</td>
                      <td class="num">
                        <span class="pw-rate-pill" [attr.data-tone]="presentTone(row.presentRate)">
                          {{ row.presentRate }}%
                        </span>
                      </td>
                      <td class="num">
                        <span class="pw-rate-pill" [attr.data-tone]="presentTone(row.feeCollectionRate ?? 0)">
                          {{ row.feeCollectionRate ?? 0 }}%
                        </span>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <div class="pw-result-empty pw-result-empty-compact">
              <strong>No scoped schools</strong>
              <p>Bind schools to this organisation to see jurisdiction aggregates.</p>
            </div>
          }
        </section>
        }
      } @else if (!error()) {
        <pw-skeleton preset="dashboard" />
      }

      <pw-modal
        [open]="createOpen()"
        [title]="createModalTitle()"
        subtitle="Creates one immediate child under your agency."
        size="sm"
        (closed)="closeCreateChild()"
      >
        <form class="pw-form" [formGroup]="createForm" (ngSubmit)="submitCreateChild()">
          <div class="pw-modal-content">
            @if (createParent(); as parent) {
              <p class="pw-modal-context">
                Parent
                <strong>{{ parent.name }}</strong>
                <span>{{ parent.agencyKindLabel || parent.code }} · {{ parent.jurisdictionCode || '—' }}</span>
              </p>
            }
            <div class="pw-form-grid">
              <label class="pw-field pw-span-2">
                <span>Agency name</span>
                <input
                  type="text"
                  formControlName="name"
                  autocomplete="off"
                  [placeholder]="createChildKind()?.label || 'Agency name'"
                />
              </label>
              <label class="pw-field">
                <span>Code</span>
                <input
                  type="text"
                  formControlName="code"
                  autocomplete="off"
                  [placeholder]="createChildKind()?.codeHint || 'moe-state'"
                />
                <span class="pw-field-hint">Lowercase letters, numbers, - or _</span>
              </label>
              <label class="pw-field">
                <span>Jurisdiction</span>
                <input
                  type="text"
                  formControlName="jurisdictionCode"
                  autocomplete="off"
                  [placeholder]="createChildKind()?.jurisdictionHint || 'NG-XX'"
                />
                <span class="pw-field-hint">
                  Must extend
                  {{ createParent()?.jurisdictionCode || 'parent scope' }}
                </span>
              </label>
            </div>
          </div>
          <div class="pw-modal-footer">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeCreateChild()">
              Cancel
            </button>
            <button
              type="submit"
              class="pw-button pw-button-primary"
              [disabled]="createForm.invalid || creating()"
            >
              {{ creating() ? 'Creating…' : 'Create agency' }}
            </button>
          </div>
        </form>
      </pw-modal>

      <pw-modal
        [open]="officersOpen()"
        [title]="officersOrg() ? officersOrg()!.name : 'Officers'"
        subtitle="Add login accounts for this immediate child agency."
        size="lg"
        (closed)="closeOfficers()"
      >
        <div class="pw-modal-content">
          @if (officersOrg(); as org) {
            <p class="pw-modal-context">
              Agency
              <strong>{{ org.name }}</strong>
              <span>{{ org.agencyKindLabel || org.code }} · {{ org.jurisdictionCode || '—' }}</span>
            </p>
          }

          <section class="pw-modal-section" aria-label="Add officer">
            <div class="pw-modal-section-head">
              <h3>New officer</h3>
              <p>Email becomes their platform login</p>
            </div>
            <form class="pw-form" [formGroup]="officerForm" (ngSubmit)="submitOfficer()">
              <div class="pw-form-grid">
                <label class="pw-field">
                  <span>Display name</span>
                  <input type="text" formControlName="displayName" autocomplete="name" placeholder="Full name" />
                </label>
                <label class="pw-field">
                  <span>Email</span>
                  <input type="email" formControlName="email" autocomplete="email" placeholder="name@agency.gov.ng" />
                </label>
                <label class="pw-field pw-span-2">
                  <span>Temporary password</span>
                  <input
                    type="text"
                    formControlName="temporaryPassword"
                    autocomplete="new-password"
                    placeholder="Leave blank to auto-generate"
                  />
                  <span class="pw-field-hint">Shown once after create if generated</span>
                </label>
              </div>
              <div class="pw-modal-inline-actions">
                <button
                  type="submit"
                  class="pw-button pw-button-primary"
                  [disabled]="officerForm.invalid || officerBusy() || officersLoading()"
                >
                  {{ officerBusy() ? 'Saving…' : 'Add officer' }}
                </button>
              </div>
            </form>
            @if (officerPasswordNotice()) {
              <p class="pw-banner" role="status">{{ officerPasswordNotice() }}</p>
            }
          </section>

          <section class="pw-modal-section" aria-label="Existing officers">
            <div class="pw-modal-section-head">
              <h3>Current officers</h3>
              <p>{{ officers().length }} account{{ officers().length === 1 ? '' : 's' }}</p>
            </div>
            @if (officersLoading()) {
              <pw-skeleton preset="list" [rows]="3" />
            } @else {
              <div class="pw-table-wrap">
                <table class="pw-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (officer of officers(); track officer.platformUserId) {
                      <tr>
                        <td>{{ officer.displayName }}</td>
                        <td>{{ officer.email }}</td>
                        <td>
                          <span
                            class="pw-pill"
                            [attr.data-tone]="officer.status === 'active' ? 'positive' : null"
                          >
                            {{ officer.status }}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            class="pw-button pw-button-secondary pw-button-sm"
                            [disabled]="officerBusy()"
                            (click)="toggleOfficerStatus(officer)"
                          >
                            {{ officer.status === 'active' ? 'Disable' : 'Enable' }}
                          </button>
                        </td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="4" class="pw-table-empty">No officers on this agency yet.</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </section>
        </div>
        <div class="pw-modal-footer">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeOfficers()">
            Close
          </button>
        </div>
      </pw-modal>
    </div>
  `,
})
export class OversightDashboardComponent implements OnInit {
  @Input({ required: true }) audience!: 'government' | 'ngo';
  @Input({ required: true }) brand!: string;
  @Input({ required: true }) title!: string;
  @Input({ required: true }) subtitle!: string;

  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);

  readonly orgs = signal<OversightOrg[]>([]);
  readonly dashboard = signal<OversightDashboard | null>(null);
  readonly loadingDashboard = signal(true);
  readonly exportingDashboard = signal(false);
  readonly error = signal<string | null>(null);
  readonly createNotice = signal<string | null>(null);
  readonly createOpen = signal(false);
  readonly creating = signal(false);
  readonly updatingOrgId = signal<string | null>(null);
  readonly createParent = signal<OversightOrg | null>(null);
  readonly createChildKind = signal<CreatableChildKind | null>(null);
  readonly officersOpen = signal(false);
  readonly officersLoading = signal(false);
  readonly officerBusy = signal(false);
  readonly officersOrg = signal<OversightOrg | null>(null);
  readonly officers = signal<OversightOfficer[]>([]);
  readonly officerPasswordNotice = signal<string | null>(null);

  readonly filters = this.fb.nonNullable.group({
    from: [''],
    to: [''],
  });

  readonly createForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3)]],
    code: ['', [Validators.required, Validators.minLength(2)]],
    jurisdictionCode: ['', [Validators.required, Validators.minLength(2)]],
  });

  readonly officerForm = this.fb.nonNullable.group({
    displayName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    temporaryPassword: [''],
  });

  get breadcrumbCrumbs() {
    return [
      { label: 'Home', link: '/' },
      { label: this.audience === 'government' ? 'Government' : 'NGO' },
    ];
  }

  ngOnInit() {
    void this.auth.hydrate().finally(() => {
      this.reloadOrganisations();
      this.reloadDashboard();
    });
  }

  canManageHierarchy() {
    return (
      this.auth.hasPermission('oversight.orgs.create') ||
      this.auth.hasPermission('oversight.orgs.manage')
    );
  }

  /** Your agency (for create) plus immediate children only (for officers / deactivate). */
  hierarchyManageRows() {
    return this.orgs().filter(
      (org) =>
        (!org.orgType || org.orgType === 'government') &&
        (org.directMember || org.immediateChild),
    );
  }

  /** First create action for your agency — e.g. FMO → Create State MoE. */
  primaryCreateAction(): { parent: OversightOrg; child: CreatableChildKind } | null {
    if (this.audience !== 'government') {
      return null;
    }
    const parent = this.orgs().find(
      (org) => org.directMember && (org.creatableChildKinds?.length ?? 0) > 0,
    );
    const child = parent?.creatableChildKinds?.[0];
    if (!parent || !child) {
      return null;
    }
    return { parent, child };
  }

  deactivateOrg(org: OversightOrg) {
    this.error.set(null);
    this.updatingOrgId.set(org.id);
    this.http
      .patch(`${API_BASE}/platform/oversight/organisations/${org.id}`, { active: false })
      .subscribe({
        next: () => {
          this.updatingOrgId.set(null);
          this.createNotice.set(`${org.name} deactivated.`);
          this.reloadOrganisations();
          this.reloadDashboard();
        },
        error: (err) => {
          this.updatingOrgId.set(null);
          this.error.set(err?.error?.message ?? 'Could not update organisation');
        },
      });
  }

  openOfficers(org: OversightOrg) {
    this.error.set(null);
    this.officerPasswordNotice.set(null);
    this.officersOrg.set(org);
    this.officersOpen.set(true);
    this.officerForm.reset({ displayName: '', email: '', temporaryPassword: '' });
    this.reloadOfficers(org.id);
  }

  closeOfficers() {
    this.officersOpen.set(false);
    this.officersOrg.set(null);
    this.officers.set([]);
    this.officerBusy.set(false);
    this.officersLoading.set(false);
    this.officerPasswordNotice.set(null);
  }

  reloadOfficers(organisationId: string) {
    this.officersLoading.set(true);
    this.http
      .get<OversightOfficer[]>(`${API_BASE}/platform/oversight/organisations/${organisationId}/members`)
      .subscribe({
        next: (rows) => {
          this.officers.set(rows);
          this.officersLoading.set(false);
        },
        error: (err) => {
          this.officersLoading.set(false);
          this.error.set(err?.error?.message ?? 'Could not load officers');
        },
      });
  }

  submitOfficer() {
    const org = this.officersOrg();
    if (!org || this.officerForm.invalid) {
      return;
    }
    const raw = this.officerForm.getRawValue();
    this.officerBusy.set(true);
    this.officerPasswordNotice.set(null);
    this.http
      .post<{ temporaryPassword?: string; email: string; created: boolean }>(
        `${API_BASE}/platform/oversight/organisations/${org.id}/officers`,
        {
          displayName: raw.displayName.trim(),
          email: raw.email.trim(),
          ...(raw.temporaryPassword.trim()
            ? { temporaryPassword: raw.temporaryPassword.trim() }
            : {}),
        },
      )
      .subscribe({
        next: (result) => {
          this.officerBusy.set(false);
          this.officerForm.reset({ displayName: '', email: '', temporaryPassword: '' });
          if (result.temporaryPassword) {
            this.officerPasswordNotice.set(
              `Login ready for ${result.email}. Temporary password: ${result.temporaryPassword}`,
            );
          }
          this.reloadOfficers(org.id);
        },
        error: (err) => {
          this.officerBusy.set(false);
          this.error.set(err?.error?.message ?? 'Could not create officer');
        },
      });
  }

  toggleOfficerStatus(officer: OversightOfficer) {
    const org = this.officersOrg();
    if (!org) {
      return;
    }
    const next = officer.status === 'active' ? 'disabled' : 'active';
    this.officerBusy.set(true);
    this.http
      .patch(
        `${API_BASE}/platform/oversight/organisations/${org.id}/officers/${officer.platformUserId}`,
        { status: next },
      )
      .subscribe({
        next: () => {
          this.officerBusy.set(false);
          this.reloadOfficers(org.id);
        },
        error: (err) => {
          this.officerBusy.set(false);
          this.error.set(err?.error?.message ?? 'Could not update officer');
        },
      });
  }

  shortChildLabel(child: CreatableChildKind) {
    switch (child.agencyKind) {
      case 'state_moe':
        return 'State MoE';
      case 'ubec':
        return 'UBEC';
      case 'subeb':
        return 'SUBEB';
      case 'lgea':
        return 'LGEA';
      default:
        return child.label;
    }
  }

  createModalTitle() {
    const child = this.createChildKind();
    return child ? `Create ${child.label}` : 'Create child agency';
  }

  openCreateChild(parent: OversightOrg, child: CreatableChildKind) {
    this.error.set(null);
    this.createNotice.set(null);
    this.createParent.set(parent);
    this.createChildKind.set(child);
    const parentCode = (parent.jurisdictionCode || 'NG').toUpperCase();
    this.createForm.reset({
      name: '',
      code: '',
      jurisdictionCode:
        child.agencyKind === 'lgea'
          ? `${parentCode}-`
          : child.agencyKind === 'state_moe'
            ? `${parentCode}-`
            : parentCode,
    });
    this.createOpen.set(true);
  }

  closeCreateChild() {
    this.createOpen.set(false);
    this.createParent.set(null);
    this.createChildKind.set(null);
    this.creating.set(false);
  }

  submitCreateChild() {
    const parent = this.createParent();
    const child = this.createChildKind();
    if (!parent || !child || this.createForm.invalid) {
      return;
    }
    const raw = this.createForm.getRawValue();
    const code = raw.code.trim().toLowerCase();
    const name = raw.name.trim();
    const jurisdictionCode = raw.jurisdictionCode.trim().toUpperCase();
    if (!code || !name || !jurisdictionCode) {
      this.error.set('Name, code, and jurisdiction are required');
      return;
    }
    this.creating.set(true);
    this.error.set(null);
    this.http
      .post(`${API_BASE}/platform/oversight/organisations`, {
        parentOrganisationId: parent.id,
        agencyKind: child.agencyKind,
        code,
        name,
        jurisdictionCode,
      })
      .subscribe({
        next: () => {
          this.creating.set(false);
          this.closeCreateChild();
          this.createNotice.set(`${child.label} created under ${parent.name}.`);
          this.reloadOrganisations();
          this.reloadDashboard();
        },
        error: (err) => {
          this.creating.set(false);
          this.error.set(err?.error?.message ?? 'Could not create organisation');
        },
      });
  }

  private reloadOrganisations() {
    this.http.get<OversightOrg[]>(`${API_BASE}/platform/oversight/me/organisations`).subscribe({
      next: (rows) =>
        this.orgs.set(rows.filter((row) => !row.orgType || row.orgType === this.audience)),
      error: () => this.orgs.set([]),
    });
  }

  reloadDashboard() {
    this.loadingDashboard.set(true);
    this.http
      .get<OversightDashboard>(`${API_BASE}/platform/reports/oversight/${this.audience}/dashboard`, {
        params: this.queryParams(),
      })
      .subscribe({
        next: (data) => {
          this.dashboard.set(data);
          this.loadingDashboard.set(false);
        },
        error: (err) => {
          this.loadingDashboard.set(false);
          this.error.set(err?.error?.message ?? 'Failed to load dashboard');
        },
      });
  }

  get generateReportLink() {
    return this.audience === 'government' ? '/gov/reports' : '/ngo/reports';
  }

  pipelineRows(board: OversightDashboard) {
    const present = board.metrics.presentRate ?? 0;
    const fees = board.metrics.feeCollectionRate ?? 0;
    const exams = board.metrics.examResults ?? 0;
    const locked = board.metrics.examLocked ?? 0;
    const lockPct = exams ? Math.round((locked / exams) * 100) : 0;
    return [
      {
        label: 'Attendance (present vs recorded)',
        pct: present,
        detail: `Present ${present}%`,
        tone: present >= 90 ? '' : 'amber',
      },
      {
        label: 'Fee collection (scoped rate)',
        pct: fees,
        detail: `${fees}% collected`,
        tone: 'sky',
      },
      {
        label: 'Exam results locked',
        pct: lockPct,
        detail: `${locked} of ${exams}`,
        tone: 'violet',
      },
    ];
  }

  quickActions(): Array<{
    label: string;
    route: string;
    tone: string;
    icon: 'chart' | 'book' | 'building' | 'search' | 'people';
  }> {
    const home = this.audience === 'government' ? '/gov' : '/ngo';
    const items: Array<{
      label: string;
      route: string;
      tone: string;
      icon: 'chart' | 'book' | 'building' | 'search' | 'people';
    }> = [
      { label: 'Generate report', route: this.generateReportLink, tone: 'green', icon: 'chart' },
      { label: 'Dashboard', route: home, tone: 'sky', icon: 'building' },
    ];
    if (this.auth.hasPermission('platform.tenants.view')) {
      items.push({ label: 'Schools', route: '/schools', tone: 'violet', icon: 'people' });
    }
    if (this.auth.hasPermission('platform.reports.view')) {
      items.push({ label: 'Platform reports', route: '/reports', tone: 'amber', icon: 'book' });
    }
    if (this.auth.hasPermission('platform.audit.view')) {
      items.push({ label: 'Audit', route: '/audit', tone: 'indigo', icon: 'search' });
    }
    return items.slice(0, 6);
  }

  canExport() {
    return this.auth.hasPermission('oversight.reports.export');
  }

  exportDashboard() {
    if (!this.canExport() || this.exportingDashboard()) {
      return;
    }
    this.exportingDashboard.set(true);
    this.http
      .get(`${API_BASE}/platform/reports/oversight/${this.audience}/dashboard`, {
        params: this.queryParams('csv'),
        responseType: 'blob',
      })
      .subscribe({
        next: (blob) => {
          this.exportingDashboard.set(false);
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          const stamp = new Date().toISOString().slice(0, 10);
          anchor.href = url;
          anchor.download = `oversight-${this.audience}-dashboard-${stamp}.csv`;
          anchor.click();
          URL.revokeObjectURL(url);
        },
        error: (err) => {
          this.exportingDashboard.set(false);
          this.error.set(err?.error?.message ?? 'Dashboard export failed');
        },
      });
  }

  schoolTypeLabel(code?: string | null) {
    if (!code) {
      return 'Unclassified';
    }
    return SCHOOL_TYPE_LABELS[code] || code;
  }

  schoolTypeRows(board: OversightDashboard): SchoolTypeRollup[] {
    if (board.bySchoolType?.length) {
      return board.bySchoolType;
    }
    const buckets = new Map<string, SchoolTypeRollup>();
    for (const row of board.bySchool) {
      const code = row.schoolType || 'other';
      const existing = buckets.get(code) ?? {
        code,
        name: this.schoolTypeLabel(code),
        schools: 0,
        students: 0,
        staff: 0,
      };
      existing.schools += 1;
      existing.students += row.students;
      existing.staff += row.staff;
      buckets.set(code, existing);
    }
    return [...buckets.values()].sort((a, b) => b.schools - a.schools || b.students - a.students);
  }

  jurisdictionMapPoints(board: OversightDashboard): CountMapPoint[] {
    const rollup = new Map<string, JurisdictionRollup>();
    const seed =
      board.byJurisdiction?.length
        ? board.byJurisdiction
        : this.fallbackJurisdictionRollup(board.bySchool);
    for (const row of seed) {
      rollup.set(row.code, { ...row });
    }

    for (const org of board.organisations ?? this.orgs()) {
      const code = org.jurisdictionCode;
      if (!code || code === 'NG') {
        continue;
      }
      if (!rollup.has(code)) {
        rollup.set(code, {
          code,
          name: this.jurisdictionLabel(code, org.name),
          schools: 0,
          students: 0,
          staff: 0,
        });
      }
    }

    return [...rollup.values()]
      .sort((a, b) => b.students - a.students || a.name.localeCompare(b.name))
      .map((row, index) => {
        const anchor = JURISDICTION_MAP_ANCHORS[row.code] ?? {
          x: 28 + ((index * 17) % 55),
          y: 30 + ((index * 13) % 45),
        };
        return {
          id: row.code,
          label: row.name,
          count: row.students,
          x: anchor.x,
          y: anchor.y,
          pinLabel: this.jurisdictionPinLabel(row.code, row.name),
          detail: `${row.schools} school${row.schools === 1 ? '' : 's'} · ${row.staff} staff`,
        };
      });
  }

  governmentMapTitle() {
    const state = this.orgs().find((org) => org.hierarchyRank === 20) ?? this.orgs()[0];
    return state?.name ?? 'State';
  }

  private jurisdictionLabel(code: string, fallback: string) {
    const labels: Record<string, string> = {
      'NG-ZA': 'Zamfara State',
      'NG-ZA-GUS': 'Gusau LGA',
      'NG-ZA-KNM': 'Kaura Namoda LGA',
      'NG-ZA-TMF': 'Talata Mafara LGA',
    };
    return labels[code] || fallback;
  }

  private jurisdictionPinLabel(code: string, name: string) {
    const pins: Record<string, string> = {
      'NG-ZA': 'Zamfara',
      'NG-ZA-GUS': 'Gusau',
      'NG-ZA-KNM': 'Kaura',
      'NG-ZA-TMF': 'Talata',
    };
    return pins[code] || name.split(/\s+/)[0];
  }

  private fallbackJurisdictionRollup(schools: DashboardSchoolRow[]): JurisdictionRollup[] {
    const buckets = new Map<string, JurisdictionRollup>();
    for (const school of schools) {
      const code = school.jurisdictionCode || 'unknown';
      const existing = buckets.get(code) ?? {
        code,
        name: code === 'unknown' ? 'Unassigned' : code,
        schools: 0,
        students: 0,
        staff: 0,
      };
      existing.schools += 1;
      existing.students += school.students;
      existing.staff += school.staff;
      buckets.set(code, existing);
    }
    return [...buckets.values()].sort((a, b) => b.students - a.students);
  }

  presentTone(rate: number): 'good' | 'warn' | 'bad' | null {
    if (rate >= 85) {
      return 'good';
    }
    if (rate >= 70) {
      return 'warn';
    }
    if (rate > 0) {
      return 'bad';
    }
    return null;
  }

  private queryParams(format: 'json' | 'csv' = 'json') {
    const value = this.filters.getRawValue();
    let params = new HttpParams().set('format', format);
    if (value.from) {
      params = params.set('from', value.from);
    }
    if (value.to) {
      params = params.set('to', value.to);
    }
    return params;
  }
}
