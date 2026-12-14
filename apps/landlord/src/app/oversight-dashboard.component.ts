import { DecimalPipe } from '@angular/common';
import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import {
  CountMapComponent,
  IconComponent,
  ModalComponent,
  NIGERIA_STATES,
  PageHeaderComponent,
  SkeletonComponent,
  nigeriaAvailableStates,
  nigeriaLgaSelectOptions,
  nigeriaStateCodeFromJurisdiction,
  nigeriaStateName as stateDisplayName,
  nigeriaStateSlug,
  type CountMapPoint,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface CreatableChildKind {
  agencyKind: 'state_moe' | 'ubec' | 'subeb' | 'lgea' | 'ngo';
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

interface OversightActorScope {
  level: 'federal' | 'state' | 'lgea' | 'programme';
  primaryJurisdiction: string | null;
  mapVariant: 'nigeria' | 'zamfara' | 'state' | 'plane';
}

interface OversightDashboard {
  orgType: 'government' | 'ngo';
  generatedAt: string;
  actorScope?: OversightActorScope;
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

/** Fallback plane anchors when a jurisdiction is outside detailed LGA geometry (GEO-04). */
const JURISDICTION_MAP_ANCHORS: Record<string, { x: number; y: number }> = {
  NG: { x: 78, y: 18 },
  'NG-ZA': { x: 50, y: 52 },
  'NG-ZA-GUS': { x: 58, y: 58 },
  'NG-ZA-KNM': { x: 54, y: 28 },
  'NG-ZA-TMF': { x: 28, y: 36 },
  // Kaduna tree silhouette anchors (seed data; not full LGA polygons).
  'NG-KD': { x: 42, y: 40 },
  'NG-KD-KAD': { x: 44, y: 42 },
  'NG-KD-ZAR': { x: 38, y: 36 },
  'NG-KD-JEM': { x: 48, y: 46 },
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
      :host {
        display: block;
      }

      .pw-oversight-kpis {
        margin-top: 0.15rem;
      }

      .pw-oversight-kpis .pw-kpi-copy em {
        display: block;
      }

      .pw-hierarchy-panel .pw-panel-head p {
        max-width: 42rem;
      }

      .pw-hierarchy-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
        margin-top: 0.15rem;
        align-items: center;
      }

      .pw-hierarchy-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 0.7rem;
      }

      .pw-hierarchy-list > li {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 0.85rem 1.25rem;
        align-items: center;
        padding: 1rem 1.1rem;
        border: 1px solid color-mix(in srgb, var(--pw-separator) 88%, #9bb5a1);
        border-radius: 0.85rem;
        background:
          linear-gradient(
            135deg,
            color-mix(in srgb, var(--pw-elevated) 94%, #e8f2eb) 0%,
            var(--pw-elevated) 48%,
            var(--pw-elevated) 100%
          );
        transition:
          border-color 160ms ease,
          transform 160ms ease,
          box-shadow 160ms ease;
      }

      .pw-hierarchy-list > li:hover {
        border-color: color-mix(in srgb, var(--pw-accent) 28%, var(--pw-separator));
        box-shadow: 0 10px 24px rgba(15, 61, 33, 0.05);
      }

      .pw-hierarchy-list > li[data-role='yours'] {
        border-color: color-mix(in srgb, var(--pw-accent) 22%, var(--pw-separator));
        background:
          linear-gradient(
            135deg,
            color-mix(in srgb, var(--pw-accent-soft, #e8f5ee) 70%, var(--pw-elevated)) 0%,
            var(--pw-elevated) 55%
          );
      }

      .pw-hierarchy-copy {
        min-width: 0;
        display: grid;
        gap: 0.35rem;
      }

      .pw-hierarchy-list strong {
        display: block;
        color: var(--pw-label);
        font-size: 0.95rem;
        font-weight: 650;
        letter-spacing: -0.01em;
      }

      .pw-hierarchy-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.35rem 0.45rem;
        font-size: 0.78rem;
        color: var(--pw-secondary);
      }

      .pw-hierarchy-meta .kind {
        color: var(--pw-label);
        font-weight: 600;
      }

      .pw-hierarchy-meta .sep {
        color: var(--pw-tertiary);
        opacity: 0.7;
      }

      .pw-hierarchy-badge {
        display: inline-flex;
        align-items: center;
        padding: 0.15rem 0.5rem;
        border-radius: 0.4rem;
        font-size: 0.68rem;
        font-weight: 700;
        letter-spacing: 0.03em;
        text-transform: uppercase;
        background: var(--pw-fill);
        color: var(--pw-secondary);
        border: 1px solid var(--pw-separator);
      }

      .pw-hierarchy-badge[data-tone='own'] {
        background: color-mix(in srgb, var(--pw-accent) 12%, var(--pw-elevated));
        color: var(--pw-accent);
        border-color: color-mix(in srgb, var(--pw-accent) 22%, var(--pw-separator));
      }

      .pw-hierarchy-badge[data-tone='child'] {
        background: color-mix(in srgb, #1e293b 6%, var(--pw-elevated));
        color: var(--pw-secondary);
      }

      .pw-dash-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.65rem;
        align-items: flex-end;
      }

      .pw-filter-inline {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem;
        align-items: flex-end;
        padding: 0.35rem 0.45rem 0.35rem 0.55rem;
        border-radius: 0.75rem;
        background: color-mix(in srgb, var(--pw-fill) 75%, var(--pw-elevated));
        border: 1px solid var(--pw-separator);
      }

      .pw-filter-inline .pw-field {
        margin: 0;
        min-width: 8.5rem;
      }

      .pw-filter-inline .pw-field > span {
        font-size: 0.68rem;
        letter-spacing: 0.04em;
      }

      .pw-scope-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.65rem 1rem;
        margin: 0;
        padding: 0.85rem 1.05rem;
        border-radius: 0.9rem;
        background:
          linear-gradient(
            120deg,
            color-mix(in srgb, var(--pw-accent-soft, #e8f5ee) 55%, var(--pw-elevated)),
            var(--pw-elevated) 42%
          );
        border: 1px solid color-mix(in srgb, var(--pw-separator) 85%, #9bb5a1);
      }
      .pw-scope-meta > .label {
        font-size: 0.68rem;
        font-weight: 700;
        letter-spacing: 0.07em;
        text-transform: uppercase;
        color: var(--pw-tertiary);
        padding: 0.2rem 0.45rem;
        border-radius: 0.35rem;
        background: color-mix(in srgb, var(--pw-elevated) 80%, transparent);
        border: 1px solid var(--pw-separator);
      }
      .pw-scope-meta .orgs {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.4rem 0.7rem;
        font-size: 0.8125rem;
        color: var(--pw-secondary);
        min-width: 0;
        flex: 1;
      }
      .pw-scope-meta .orgs strong {
        color: var(--pw-label);
        font-weight: 650;
      }
      .pw-scope-meta .orgs .meta {
        color: var(--pw-tertiary);
      }

      .pw-map-panel {
        overflow: hidden;
      }

      .pw-map-panel .pw-panel-head {
        margin-bottom: 0.85rem;
      }

      .pw-map-panel,
      .pw-schools-panel,
      .pw-dash-secondary > .pw-panel {
        box-shadow: none;
      }

      .pw-schools-panel .pw-panel-head,
      .pw-dash-secondary .pw-panel-head {
        margin-bottom: 0.35rem;
      }

      @media (max-width: 720px) {
        .pw-hierarchy-list > li {
          grid-template-columns: 1fr;
        }

        .pw-hierarchy-actions {
          width: 100%;
        }
      }

      .pw-oversight-donut {
        width: 138px;
        height: 138px;
        margin: 0.55rem auto 0;
        border-radius: 999px;
        display: grid;
        place-items: center;
        background: conic-gradient(
          var(--pw-accent) 0 var(--rate),
          color-mix(in srgb, var(--pw-fill) 88%, #c5d5c9) var(--rate) 100%
        );
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pw-separator) 70%, transparent);
      }
      .pw-oversight-donut-hole {
        width: 88px;
        height: 88px;
        border-radius: 999px;
        background: var(--pw-elevated);
        display: grid;
        place-items: center;
        text-align: center;
        font-size: 0.72rem;
        font-weight: 500;
        color: var(--pw-tertiary);
        box-shadow: 0 0 0 6px color-mix(in srgb, var(--pw-elevated) 92%, transparent);
      }
      .pw-oversight-donut-hole strong {
        display: block;
        font-family: var(--pw-font-display);
        font-size: 1.4rem;
        font-weight: 700;
        letter-spacing: -0.03em;
        color: var(--pw-label);
        line-height: 1.1;
      }

      .pw-att-split {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.55rem;
        margin-top: 1.1rem;
      }
      .pw-att-split article {
        padding: 0.75rem 0.65rem;
        border-radius: 0.7rem;
        border: 1px solid var(--pw-separator);
        background: color-mix(in srgb, var(--pw-fill) 70%, var(--pw-elevated));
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
        padding: 0.8rem 0.55rem;
        margin: 0 -0.55rem;
        border-radius: 0.55rem;
        border-bottom: 0;
      }
      .pw-type-list li + li {
        border-top: 1px solid var(--pw-separator);
        border-radius: 0;
      }
      .pw-type-list li:hover {
        background: color-mix(in srgb, var(--pw-fill) 65%, transparent);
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
        padding: 0.8rem 0.65rem;
        border-bottom: 1px solid var(--pw-separator);
        vertical-align: middle;
      }
      .pw-stat-table tbody tr:last-child td {
        border-bottom: 0;
      }
      .pw-stat-table tbody tr:hover td {
        background: color-mix(in srgb, var(--pw-fill) 72%, transparent);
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
              Onboard {{ shortChildLabel(action.child) }}
            </button>
          }
          @if (canOnboardNgo()) {
            <button type="button" class="pw-button pw-button-primary" (click)="openNgoOnboarding()">
              Onboard NGO programme
            </button>
          }
          <a
            class="pw-button"
            [class.pw-button-primary]="!primaryCreateAction() && !canOnboardNgo()"
            [class.pw-button-secondary]="!!primaryCreateAction() || canOnboardNgo()"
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
        <section class="pw-panel pw-hierarchy-panel" aria-label="Immediate child agencies">
          <header class="pw-panel-head">
            <div>
              <h2>Your agency &amp; immediate children</h2>
              <p>
                Onboard the next agency in the chain. Officer logins are managed only on immediate children.
              </p>
            </div>
            @if (primaryCreateAction(); as action) {
              <button
                type="button"
                class="pw-button pw-button-primary"
                (click)="openCreateChild(action.parent, action.child)"
              >
                Onboard {{ shortChildLabel(action.child) }}
              </button>
            }
          </header>
          <ul class="pw-hierarchy-list">
            @for (org of hierarchyManageRows(); track org.id) {
              <li [attr.data-role]="org.directMember ? 'yours' : 'child'">
                <div class="pw-hierarchy-copy">
                  <strong>{{ org.name }}</strong>
                  <div class="pw-hierarchy-meta">
                    <span class="kind">{{ org.agencyKindLabel || org.code }}</span>
                    <span class="sep" aria-hidden="true">·</span>
                    <span>{{ org.jurisdictionCode || '—' }}</span>
                    <span
                      class="pw-hierarchy-badge"
                      [attr.data-tone]="org.directMember ? 'own' : 'child'"
                    >
                      {{ org.directMember ? 'Your agency' : 'Child' }}
                    </span>
                  </div>
                </div>
                <div class="pw-hierarchy-actions">
                  @if (org.directMember) {
                    @for (child of org.creatableChildKinds || []; track child.agencyKind) {
                      <button
                        type="button"
                        class="pw-button pw-button-primary"
                        (click)="openCreateChild(org, child)"
                      >
                        Onboard {{ shortChildLabel(child) }}
                      </button>
                    }
                    @if (!(org.creatableChildKinds?.length)) {
                      <span class="pw-hint" style="margin: 0">End of chain for this agency.</span>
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
              <h2>{{ governmentMapHeading() }}</h2>
              <p>{{ governmentMapSubtitle() }}</p>
            </div>
            <span class="pw-pill">{{ jurisdictionMapPoints(board).length }} regions</span>
          </header>
          <pw-count-map
            [points]="jurisdictionMapPoints(board)"
            [ariaLabel]="governmentMapAriaLabel()"
            tone="green"
            countUnit="Enrolment"
            [rankTitle]="governmentMapRankTitle()"
            [mapTitle]="governmentMapTitle()"
            [showZeros]="true"
            [mapVariant]="governmentMapVariant(board)"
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
              <p>
                Schools appear when an LGEA (or NGO programme) in your tree has linked institutions.
              </p>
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
        [subtitle]="createModalSubtitle()"
        size="lg"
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
            } @else if (createChildKind()?.agencyKind === 'ngo') {
              <p class="pw-modal-context">
                Programme
                <strong>NGO onboarding</strong>
                <span>Jurisdiction-scoped education programme</span>
              </p>
            }

            <section class="pw-modal-section" aria-label="Organisation">
              <div class="pw-modal-section-head">
                <h3>Organisation</h3>
              </div>
              <div class="pw-form-grid">
                <label class="pw-field pw-span-2">
                  <span>{{ createChildKind()?.agencyKind === 'ngo' ? 'Programme name' : 'Agency name' }}</span>
                  <input
                    type="text"
                    formControlName="name"
                    autocomplete="organization"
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
                    [readonly]="createUsesStateSelect() || createUsesLgaSelect()"
                  />
                  <span class="pw-field-hint">Lowercase letters, numbers, - or _</span>
                </label>
                @if (createUsesStateSelect()) {
                  <label class="pw-field">
                    <span>State</span>
                    <select formControlName="jurisdictionCode" (change)="onCreateStateSelected()">
                      <option value="">Select state</option>
                      @for (state of availableStatesForCreate(); track state.code) {
                        <option [value]="state.code">{{ state.name }}</option>
                      }
                    </select>
                    <span class="pw-field-hint">
                      {{
                        createChildKind()?.agencyKind === 'state_moe'
                          ? 'Only states without an existing State MoE'
                          : 'Programme jurisdiction'
                      }}
                    </span>
                  </label>
                } @else if (createUsesLgaSelect()) {
                  <label class="pw-field">
                    <span>Local government</span>
                    <select formControlName="jurisdictionCode" (change)="onCreateLgaSelected()">
                      <option value="">Select LGA</option>
                      @for (lga of availableLgasForCreate(); track lga.code) {
                        <option [value]="lga.code">{{ lga.name }}</option>
                      }
                    </select>
                    <span class="pw-field-hint">
                      LGAs under {{ nigeriaStateName(createParentStateCode()) }} that are not yet onboarded
                    </span>
                  </label>
                } @else {
                  <label class="pw-field">
                    <span>Jurisdiction</span>
                    <input
                      type="text"
                      formControlName="jurisdictionCode"
                      autocomplete="off"
                      [placeholder]="createChildKind()?.jurisdictionHint || 'NG-XX'"
                      [readonly]="createJurisdictionLocked()"
                    />
                    <span class="pw-field-hint">
                      @if (createJurisdictionLocked()) {
                        Inherited from parent agency
                      } @else if (createParent()) {
                        Must extend {{ createParent()!.jurisdictionCode || 'parent scope' }}
                      } @else {
                        e.g. NG-ZA
                      }
                    </span>
                  </label>
                }
                @if (createChildKind()?.agencyKind === 'ngo') {
                  <label class="pw-field pw-span-2">
                    <span>Programme code</span>
                    <input type="text" formControlName="programmeCode" autocomplete="off" placeholder="PROG-ZA-LITERACY" />
                  </label>
                }
                <label class="pw-field">
                  <span>Contact email</span>
                  <input type="email" formControlName="contactEmail" autocomplete="email" placeholder="office@agency.gov.ng" />
                </label>
                <label class="pw-field">
                  <span>Contact phone</span>
                  <input type="tel" formControlName="contactPhone" autocomplete="tel" placeholder="+234…" />
                </label>
              </div>
            </section>

            <section class="pw-modal-section" aria-label="Administrator">
              <div class="pw-modal-section-head">
                <h3>Administrator login</h3>
                <p>Platform portal access for this {{ createChildKind()?.agencyKind === 'ngo' ? 'programme' : 'agency' }}</p>
              </div>
              <div class="pw-form-grid">
                <label class="pw-field">
                  <span>Full name</span>
                  <input type="text" formControlName="adminDisplayName" autocomplete="name" placeholder="Director name" />
                </label>
                <label class="pw-field">
                  <span>Email</span>
                  <input type="email" formControlName="adminEmail" autocomplete="username" placeholder="director@agency.gov.ng" />
                </label>
                <label class="pw-field">
                  <span>Temporary password</span>
                  <input type="text" formControlName="adminPassword" autocomplete="new-password" placeholder="Min. 8 characters" />
                </label>
                <label class="pw-field">
                  <span>Confirm password</span>
                  <input type="text" formControlName="adminPasswordConfirm" autocomplete="new-password" />
                  @if (createForm.hasError('passwordMismatch') && createForm.controls.adminPasswordConfirm.dirty) {
                    <span class="pw-field-error">Passwords do not match.</span>
                  }
                  <span class="pw-field-hint">Share securely with the officer after create</span>
                </label>
              </div>
            </section>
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
              {{ creating() ? 'Creating…' : createSubmitLabel() }}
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

  readonly createForm = this.fb.nonNullable.group(
    {
      name: ['', [Validators.required, Validators.minLength(3)]],
      code: ['', [Validators.required, Validators.minLength(2)]],
      jurisdictionCode: ['', [Validators.required, Validators.minLength(2)]],
      programmeCode: [''],
      contactEmail: ['', [Validators.email]],
      contactPhone: [''],
      adminDisplayName: ['', [Validators.required, Validators.minLength(2)]],
      adminEmail: ['', [Validators.required, Validators.email]],
      adminPassword: ['', [Validators.required, Validators.minLength(8)]],
      adminPasswordConfirm: ['', [Validators.required, Validators.minLength(8)]],
    },
    {
      validators: (group) => {
        const password = group.get('adminPassword')?.value;
        const confirm = group.get('adminPasswordConfirm')?.value;
        if (!password || !confirm) {
          return null;
        }
        return password === confirm ? null : { passwordMismatch: true };
      },
    },
  );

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

  canOnboardNgo() {
    return this.audience === 'ngo' && this.auth.hasPermission('oversight.orgs.manage');
  }

  openNgoOnboarding() {
    this.error.set(null);
    this.createNotice.set(null);
    this.createParent.set(null);
    this.createChildKind.set({
      agencyKind: 'ngo',
      label: 'NGO programme',
      hierarchyRank: 90,
      codeHint: 'educate-{state}',
      jurisdictionHint: 'NG-XX',
    });
    this.createForm.reset({
      name: '',
      code: '',
      jurisdictionCode: '',
      programmeCode: '',
      contactEmail: '',
      contactPhone: '',
      adminDisplayName: '',
      adminEmail: '',
      adminPassword: '',
      adminPasswordConfirm: '',
    });
    this.createForm.controls.programmeCode.setValidators([
      Validators.required,
      Validators.minLength(2),
    ]);
    this.createForm.controls.programmeCode.updateValueAndValidity();
    this.createOpen.set(true);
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
      case 'ngo':
        return 'NGO';
      default:
        return child.label;
    }
  }

  createModalTitle() {
    const child = this.createChildKind();
    if (!child) {
      return 'Onboard organisation';
    }
    return child.agencyKind === 'ngo' ? 'Onboard NGO programme' : `Onboard ${child.label}`;
  }

  createModalSubtitle() {
    const child = this.createChildKind();
    if (child?.agencyKind === 'ngo') {
      return 'Collect programme details and the primary officer login for the platform NGO portal.';
    }
    return 'Collect agency details and the primary administrator login under your organisation.';
  }

  createSubmitLabel() {
    const child = this.createChildKind();
    if (child?.agencyKind === 'ngo') {
      return 'Onboard NGO';
    }
    if (child?.agencyKind === 'state_moe') {
      return 'Onboard State MoE';
    }
    if (child?.agencyKind === 'lgea') {
      return 'Onboard LGEA';
    }
    return child ? `Onboard ${this.shortChildLabel(child)}` : 'Create organisation';
  }

  createUsesStateSelect() {
    const kind = this.createChildKind()?.agencyKind;
    return kind === 'state_moe' || kind === 'ngo';
  }

  createUsesLgaSelect() {
    return this.createChildKind()?.agencyKind === 'lgea';
  }

  createJurisdictionLocked() {
    const kind = this.createChildKind()?.agencyKind;
    return kind === 'ubec' || kind === 'subeb';
  }

  createParentStateCode() {
    return nigeriaStateCodeFromJurisdiction(this.createParent()?.jurisdictionCode) || '';
  }

  nigeriaStateName(code?: string | null) {
    return stateDisplayName(code);
  }

  availableStatesForCreate() {
    const existing = this.orgs()
      .filter((org) => org.agencyKind === 'state_moe' && org.jurisdictionCode)
      .map((org) => String(org.jurisdictionCode).toUpperCase());
    if (this.createChildKind()?.agencyKind === 'ngo') {
      return NIGERIA_STATES;
    }
    return nigeriaAvailableStates(existing);
  }

  availableLgasForCreate() {
    const stateCode = this.createParentStateCode();
    const existing = this.orgs()
      .filter((org) => org.agencyKind === 'lgea' && org.jurisdictionCode)
      .map((org) => String(org.jurisdictionCode).toUpperCase());
    return nigeriaLgaSelectOptions(stateCode, existing);
  }

  onCreateStateSelected() {
    const child = this.createChildKind();
    const stateCode = this.createForm.controls.jurisdictionCode.value.trim().toUpperCase();
    if (!child || !stateCode) {
      return;
    }
    const slug = nigeriaStateSlug(stateCode);
    const stateName = stateDisplayName(stateCode);
    if (child.agencyKind === 'state_moe') {
      this.createForm.patchValue({
        name: `${stateName} State Ministry of Education`,
        code: `moe-${slug}`,
        jurisdictionCode: stateCode,
      });
      return;
    }
    if (child.agencyKind === 'ngo') {
      const currentName = this.createForm.controls.name.value.trim();
      this.createForm.patchValue({
        code: this.createForm.controls.code.value.trim() || `educate-${slug}`,
        programmeCode:
          this.createForm.controls.programmeCode.value.trim() ||
          `PROG-${stateCode.replace('NG-', '')}-LIT`,
        name: currentName || `Educate ${stateName} Initiative`,
        jurisdictionCode: stateCode,
      });
    }
  }

  onCreateLgaSelected() {
    const code = this.createForm.controls.jurisdictionCode.value.trim().toUpperCase();
    const option = this.availableLgasForCreate().find((row) => row.code === code);
    if (!option) {
      return;
    }
    const slug = option.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    this.createForm.patchValue({
      name: `${option.name} Local Government Education Authority`,
      code: `lgea-${slug}`,
      jurisdictionCode: option.code,
    });
  }

  openCreateChild(parent: OversightOrg, child: CreatableChildKind) {
    this.error.set(null);
    this.createNotice.set(null);
    this.createParent.set(parent);
    this.createChildKind.set(child);
    const parentCode = (parent.jurisdictionCode || 'NG').toUpperCase();
    this.createForm.controls.programmeCode.clearValidators();
    this.createForm.controls.programmeCode.updateValueAndValidity();
    this.createForm.reset({
      name: '',
      code: '',
      jurisdictionCode:
        child.agencyKind === 'lgea' || child.agencyKind === 'state_moe'
          ? ''
          : parentCode,
      programmeCode: '',
      contactEmail: '',
      contactPhone: '',
      adminDisplayName: '',
      adminEmail: '',
      adminPassword: '',
      adminPasswordConfirm: '',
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
    if (!child || this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }
    if (child.agencyKind !== 'ngo' && !parent) {
      this.error.set('Parent organisation is required');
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
      .post<{ admin?: { email: string } }>(`${API_BASE}/platform/oversight/organisations`, {
        ...(parent ? { parentOrganisationId: parent.id } : { parentOrganisationId: null }),
        agencyKind: child.agencyKind,
        code,
        name,
        jurisdictionCode,
        ...(child.agencyKind === 'ngo' || raw.programmeCode.trim()
          ? { programmeCode: raw.programmeCode.trim() || null }
          : {}),
        ...(raw.contactEmail.trim() ? { contactEmail: raw.contactEmail.trim() } : {}),
        ...(raw.contactPhone.trim() ? { contactPhone: raw.contactPhone.trim() } : {}),
        adminEmail: raw.adminEmail.trim().toLowerCase(),
        adminDisplayName: raw.adminDisplayName.trim(),
        adminPassword: raw.adminPassword,
      })
      .subscribe({
        next: (result) => {
          this.creating.set(false);
          this.closeCreateChild();
          const adminEmail = result.admin?.email || raw.adminEmail.trim().toLowerCase();
          this.createNotice.set(
            parent
              ? `${child.label} created under ${parent.name}. Admin login: ${adminEmail}`
              : `${child.label} onboarded. Admin login: ${adminEmail}`,
          );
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
    const variant = this.governmentMapVariant(board);
    const federal = variant === 'nigeria';
    const rollup = new Map<string, JurisdictionRollup>();
    const seed =
      board.byJurisdiction?.length
        ? board.byJurisdiction
        : this.fallbackJurisdictionRollup(board.bySchool);
    for (const row of seed) {
      const code = federal
        ? nigeriaStateCodeFromJurisdiction(row.code) || row.code
        : row.code;
      const existing = rollup.get(code);
      if (existing) {
        existing.schools += row.schools;
        existing.students += row.students;
        existing.staff += row.staff;
      } else {
        rollup.set(code, {
          code,
          name: federal ? `${stateDisplayName(code)} State` : this.jurisdictionLabel(code, row.name),
          schools: row.schools,
          students: row.students,
          staff: row.staff,
        });
      }
    }

    // Seed empty regions in scope so FMO sees every state MoE and states see every LGEA.
    for (const org of board.organisations ?? this.orgs()) {
      const raw = org.jurisdictionCode;
      if (!raw || raw === 'NG') {
        continue;
      }
      const rank = org.hierarchyRank;
      const kind = org.agencyKind;
      if (federal) {
        const isStateMoe = kind === 'state_moe' || rank === 20;
        if (!isStateMoe) {
          continue;
        }
      } else {
        const isLgea = kind === 'lgea' || rank === 50;
        if (!isLgea) {
          continue;
        }
      }
      const code = federal ? nigeriaStateCodeFromJurisdiction(raw) || raw : raw;
      if (!rollup.has(code)) {
        rollup.set(code, {
          code,
          name: federal
            ? `${stateDisplayName(code)} State`
            : this.jurisdictionLabel(code, org.name),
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

  governmentMapVariant(board?: OversightDashboard | null): 'nigeria' | 'zamfara' | 'state' | 'plane' {
    const scope = board?.actorScope ?? this.dashboard()?.actorScope;
    if (scope?.mapVariant) {
      return scope.mapVariant;
    }
    if (this.audience !== 'government') {
      return 'plane';
    }
    if (this.isFederalScope()) {
      return 'nigeria';
    }
    const stateCode = this.activeStateCode();
    if (stateCode === 'NG-ZA') {
      return 'zamfara';
    }
    return stateCode ? 'state' : 'plane';
  }

  governmentMapTitle() {
    const scope = this.dashboard()?.actorScope;
    if (scope?.level === 'federal' || this.isFederalScope()) {
      return 'Federal Republic of Nigeria';
    }
    if (this.audience !== 'government') {
      return '';
    }
    const stateCode =
      nigeriaStateCodeFromJurisdiction(scope?.primaryJurisdiction) || this.activeStateCode();
    if (stateCode) {
      return `${stateDisplayName(stateCode)} State`;
    }
    const state = this.orgs().find((org) => org.hierarchyRank === 20) ?? this.orgs()[0];
    return state?.name ?? 'State';
  }

  governmentMapHeading() {
    const scope = this.dashboard()?.actorScope;
    if (this.audience !== 'government') {
      return 'Enrolment by area';
    }
    if (scope?.level === 'federal' || this.isFederalScope()) {
      return 'Enrolment by state';
    }
    return 'Enrolment by LGA';
  }

  governmentMapSubtitle() {
    const scope = this.dashboard()?.actorScope;
    if (this.audience !== 'government') {
      return 'Student counts by linked school jurisdictions';
    }
    if (scope?.level === 'federal' || this.isFederalScope()) {
      return 'Student counts across states in federal scope';
    }
    return 'Student counts across local government areas in scope';
  }

  governmentMapRankTitle() {
    const scope = this.dashboard()?.actorScope;
    if (this.audience !== 'government') {
      return 'Top areas';
    }
    if (scope?.level === 'federal' || this.isFederalScope()) {
      return 'Top states';
    }
    return 'Top LGAs';
  }

  governmentMapAriaLabel() {
    const scope = this.dashboard()?.actorScope;
    if (this.audience !== 'government') {
      return 'Map of student counts by area';
    }
    if (scope?.level === 'federal' || this.isFederalScope()) {
      return 'Nigeria map of student counts by state';
    }
    return 'State map of student counts by local area';
  }

  private isFederalScope() {
    const scope = this.dashboard()?.actorScope;
    if (scope?.level === 'federal') {
      return true;
    }
    return this.orgs().some(
      (org) =>
        org.directMember &&
        (org.agencyKind === 'federal_moe' ||
          org.jurisdictionCode === 'NG' ||
          org.hierarchyRank === 10),
    );
  }

  private activeStateCode() {
    const scope = this.dashboard()?.actorScope;
    const fromScope = nigeriaStateCodeFromJurisdiction(scope?.primaryJurisdiction);
    if (fromScope) {
      return fromScope;
    }
    const member = this.orgs().find((org) => org.directMember && org.jurisdictionCode);
    return nigeriaStateCodeFromJurisdiction(member?.jurisdictionCode);
  }

  private jurisdictionLabel(code: string, fallback: string) {
    const state = nigeriaStateCodeFromJurisdiction(code);
    if (code === state && state) {
      return `${stateDisplayName(state)} State`;
    }
    const labels: Record<string, string> = {
      'NG-ZA-GUS': 'Gusau LGA',
      'NG-ZA-KNM': 'Kaura Namoda LGA',
      'NG-ZA-TMF': 'Talata Mafara LGA',
      'NG-KD-MET': 'Kaduna Metropolitan LGA',
    };
    return labels[code] || fallback;
  }

  private jurisdictionPinLabel(code: string, name: string) {
    const pins: Record<string, string> = {
      'NG-ZA': 'ZA',
      'NG-KD': 'KD',
      'NG-ZA-GUS': 'Gusau',
      'NG-ZA-KNM': 'Kaura',
      'NG-ZA-TMF': 'Talata',
      'NG-KD-MET': 'Metro',
    };
    if (pins[code]) {
      return pins[code];
    }
    const state = nigeriaStateCodeFromJurisdiction(code);
    if (state && code === state) {
      return state.slice(3);
    }
    return name.split(/\s+/)[0];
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
