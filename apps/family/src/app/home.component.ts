import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import {
  BrandingService,
  ConfirmHostComponent,
  ConfirmService,
  FrameComponent,
  IconComponent,
  PaystackCheckoutService,
  SkeletonComponent,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { TenantBrandingLoader } from './tenant-branding.loader';
import {
  type FamilyTabId,
  familyPageSubtitle,
  familyPageTitle,
  filterFamilyNav,
  isFamilyTabId,
} from './nav-catalog';

interface FamilyChild {
  studentId: string;
  admissionNumber: string;
  firstName: string;
  lastName: string;
  status: string;
  relationship: string;
}

interface FeeInvoice {
  id: string;
  invoiceNumber: string;
  description: string;
  amountMinor: number;
  paidMinor?: number;
  outstandingMinor?: number;
  currency?: string;
  status: string;
  issuedOn: string;
}

interface FamilyOpenFee {
  id: string;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  invoiceNumber: string;
  description: string;
  amountMinor: number;
  outstandingMinor: number;
  currency: string;
  status: string;
  allowPartial: boolean;
  minPaymentMinor: number;
}

interface AttendanceEvent {
  id: string;
  eventType: string;
  occurredAt: string;
  withinGeofence: boolean | null;
}

interface Notice {
  id: string;
  title: string;
  bodyText: string;
  publishedAt: string;
}

interface ExamResult {
  id: string;
  paperTitle: string;
  scoreMarks: number;
  totalMarks: number;
  locked: boolean;
  gradedAt: string;
}

interface FamilyReportCard {
  id: string;
  periodName: string;
  averagePercent: number;
  gradeLabel: string;
  issuedAt: string;
}

interface FamilyAssignment {
  id: string;
  title: string;
  courseTitle: string;
  dueAt: string | null;
  submissionId: string | null;
  submissionStatus: string | null;
  scoreMarks: number | null;
}

interface FamilyCbtSession {
  id: string;
  paperTitle: string;
  closesAt: string;
  durationMinutes: number;
  attemptId: string | null;
  submitted: boolean;
  paper?: {
    questions: Array<{ id: string; prompt: string; marks: number }>;
  };
}

interface FamilyAdmissionApplication {
  id: string;
  branchId: string;
  applicantFirstName: string;
  applicantLastName: string;
  status: string;
  createdAt: string;
}

interface AdmissionBranch {
  id: string;
  name: string;
  code: string;
}

interface FamilyTransport {
  assigned: boolean;
  studentId: string;
  assignmentId?: string;
  routeId?: string;
  routeCode?: string;
  routeName?: string;
  departureTime?: string | null;
  vehicleLabel?: string | null;
  vehiclePlate?: string | null;
  pickupPoint?: string | null;
  active?: boolean;
}

@Component({
  selector: 'pw-home',
  standalone: true,
  imports: [
    FrameComponent,
    IconComponent,
    SkeletonComponent,
    ConfirmHostComponent,
  ],
  styles: [
    `
      .pw-family-tabs {
        margin: 0 0 1rem;
      }
      .pw-family-layout {
        display: grid;
        grid-template-columns: minmax(15rem, 20rem) minmax(0, 1fr);
        gap: 1rem;
        align-items: start;
      }
      @media (max-width: 900px) {
        .pw-family-layout {
          grid-template-columns: 1fr;
        }
      }
      .pw-family-layout > .pw-page-stack {
        display: grid;
        gap: 1rem;
      }
      .pw-child-rail {
        display: grid;
        gap: 0.75rem;
      }
      .pw-child-card {
        appearance: none;
        width: 100%;
        text-align: left;
        border: 1px solid color-mix(in srgb, var(--pw-separator) 92%, #cdd5c8);
        background: var(--pw-elevated);
        border-radius: var(--pw-radius-panel);
        padding: 0.95rem 1.05rem;
        cursor: pointer;
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 0.85rem;
        align-items: center;
        box-shadow: var(--pw-shadow);
        transition:
          border-color 180ms var(--pw-ease),
          box-shadow 180ms var(--pw-ease);
      }
      .pw-child-card:hover {
        border-color: color-mix(in srgb, var(--pw-accent) 24%, var(--pw-separator));
        box-shadow:
          0 1px 3px rgba(15, 23, 42, 0.05),
          0 14px 28px -16px rgba(15, 23, 42, 0.16);
      }
      .pw-child-card.is-selected {
        border-color: color-mix(in srgb, var(--pw-accent) 40%, var(--pw-separator));
        background: color-mix(in srgb, var(--pw-accent-soft) 45%, var(--pw-elevated));
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--pw-accent) 12%, transparent);
      }
      .pw-child-card:focus-visible {
        outline: none;
        box-shadow: var(--pw-ring);
      }
      .pw-child-avatar {
        width: 2.85rem;
        height: 2.85rem;
        border-radius: 999px;
        display: grid;
        place-items: center;
        font-weight: 700;
        font-size: 0.85rem;
        color: var(--pw-accent-deep);
        background: color-mix(in srgb, var(--pw-accent-soft) 88%, #fff);
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pw-accent) 12%, transparent);
      }
      .pw-child-card strong {
        display: block;
        font-size: 0.95rem;
        color: var(--pw-label);
      }
      .pw-child-card span {
        display: block;
        margin-top: 0.15rem;
        font-size: 0.75rem;
        color: var(--pw-secondary);
      }
      .pw-family-layout .pw-kpi-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      @media (max-width: 720px) {
        .pw-family-layout .pw-kpi-grid {
          grid-template-columns: 1fr;
        }
      }
      .pw-notice-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 0.65rem;
      }
      .pw-notice-list li {
        padding: 0.85rem 0.9rem;
        border-radius: 0.8rem;
        background: var(--pw-fill);
        border: 1px solid transparent;
      }
      .pw-notice-list strong {
        display: block;
        margin-bottom: 0.25rem;
      }
      .pw-notice-list span {
        display: block;
        color: var(--pw-secondary);
        font-size: 0.84rem;
        line-height: 1.45;
      }
      .pw-notice-list em {
        display: block;
        margin-top: 0.45rem;
        font-style: normal;
        font-size: 0.72rem;
        color: var(--pw-tertiary);
      }
      .pw-score {
        font-variant-numeric: tabular-nums;
        font-weight: 650;
      }
      .pw-group-pay-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 0.55rem;
      }
      .pw-group-pay-row {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        gap: 0.65rem;
        align-items: start;
        padding: 0.75rem 0.85rem;
        border-radius: 0.75rem;
        border: 1px solid var(--pw-separator);
        background: var(--pw-fill);
      }
      .pw-group-pay-row input[type='checkbox'] {
        margin-top: 0.2rem;
        width: 1rem;
        height: 1rem;
      }
      .pw-group-pay-row strong {
        display: block;
        font-size: 0.88rem;
      }
      .pw-group-pay-row span {
        display: block;
        margin-top: 0.15rem;
        font-size: 0.78rem;
        color: var(--pw-secondary);
      }
      .pw-group-pay-actions {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 0.65rem;
        align-items: end;
        margin-top: 0.85rem;
      }
      @media (max-width: 640px) {
        .pw-group-pay-actions {
          grid-template-columns: 1fr;
        }
      }
    `,
  ],
  template: `
    <pw-confirm-host />
    <pw-frame
      [product]="branding.branding().shortName"
      workspace="Family"
      [markSrc]="branding.branding().logoMarkUrl"
    >
      <nav pwNav aria-label="Primary">
        @for (item of navItems(); track item.id) {
          <a
            class="pw-nav-item"
            [attr.data-tooltip]="item.label"
            href="#"
            [class.is-active]="tab() === item.id"
            (click)="setTab(item.id, $event)"
          >
            <pw-icon [name]="item.icon" />
            <span>{{ item.label }}</span>
          </a>
        }
      </nav>
      <div pwTopbar class="pw-topbar-account">
        <span class="pw-topbar-avatar" aria-hidden="true">{{ initials }}</span>
        <div class="pw-topbar-meta">
          <strong>{{ auth.user()?.displayName || 'Signed in' }}</strong>
          <span>{{ accountHint }}</span>
        </div>
        <button type="button" class="pw-topbar-action" (click)="logout()" aria-label="Sign out" title="Sign out">
          <pw-icon name="lock" />
        </button>
      </div>

      <div class="pw-page">
        <section class="pw-portal-hero" aria-label="Welcome">
          <div class="pw-portal-hero-copy">
            <p class="pw-portal-hero-kicker">
              {{ auth.isStudent() ? 'Student portal' : 'Family portal' }} ·
              {{ branding.branding().shortName }}
            </p>
            <h1>{{ tabTitle }}</h1>
            <p>{{ tabSubtitle }}</p>
          </div>
          <div class="pw-portal-hero-meta">
            <span class="pw-portal-chip">{{ todayLabel }}</span>
            @if (auth.isStudent() && auth.user()?.admissionNumber) {
              <span class="pw-portal-chip">Adm. {{ auth.user()!.admissionNumber }}</span>
            } @else if (children().length) {
              <span class="pw-portal-chip">
                {{ children().length }} linked {{ children().length === 1 ? 'child' : 'children' }}
              </span>
            }
          </div>
        </section>

        @if (error()) {
          <p class="pw-banner" role="alert">{{ error() }}</p>
        }
        @if (paymentNotice()) {
          <p class="pw-banner" role="status">{{ paymentNotice() }}</p>
        }

        <nav class="pw-tabs pw-family-tabs" role="tablist" aria-label="Family sections">
          @for (item of navItems(); track item.id) {
            <button
              type="button"
              class="pw-tab"
              role="tab"
              [class.is-active]="tab() === item.id"
              [attr.aria-selected]="tab() === item.id"
              (click)="setTab(item.id)"
            >
              {{ item.label }}
            </button>
          }
        </nav>

        <div class="pw-family-layout" [attr.aria-busy]="loading()">
          <aside class="pw-child-rail" aria-label="Linked profiles">
            <section class="pw-panel">
              <header class="pw-panel-head">
                <div>
                  <h2>Profiles</h2>
                  <p>{{ auth.isStudent() ? 'Your linked student record' : 'Choose a child to review' }}</p>
                </div>
              </header>
              @if (loading()) {
                <pw-skeleton preset="list" [rows]="3" />
              } @else {
                <div class="pw-child-rail">
                  @for (child of children(); track child.studentId) {
                    <button
                      type="button"
                      class="pw-child-card"
                      [class.is-selected]="selected()?.studentId === child.studentId"
                      (click)="selectChild(child)"
                    >
                      <span class="pw-child-avatar" aria-hidden="true">
                        {{ (child.firstName[0] || '') + (child.lastName[0] || '') }}
                      </span>
                      <span>
                        <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                        <span>{{ child.admissionNumber }} · {{ child.relationship }}</span>
                      </span>
                    </button>
                  } @empty {
                    <div class="pw-empty">
                      <strong>No linked profiles</strong>
                      <p>Ask the school front desk to grant family access.</p>
                    </div>
                  }
                </div>
              }
            </section>
          </aside>

          <div class="pw-page-stack" role="tabpanel">
            @if (tab() === 'home') {
              @if (!loading()) {
                <section class="pw-kpi-grid" aria-label="Family summary">
                  <article class="pw-kpi" data-tone="green">
                    <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="people" /></span>
                    <div class="pw-kpi-copy">
                      <span>{{ auth.isStudent() ? 'Profile' : 'Children' }}</span>
                      <strong>
                        @if (auth.isStudent() && auth.user()?.admissionNumber) {
                          {{ auth.user()!.admissionNumber }}
                        } @else {
                          {{ children().length }}
                        }
                      </strong>
                      <em>{{ auth.isStudent() ? 'Admission number' : 'Verified on this account' }}</em>
                    </div>
                  </article>
                  <button type="button" class="pw-kpi" data-tone="amber" (click)="setTab('fees')">
                    <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="card" /></span>
                    <div class="pw-kpi-copy">
                      <span>Open fees</span>
                      <strong>{{ auth.isStudent() ? studentOpenFeesCount() : selected() ? outstandingCount() : '—' }}</strong>
                      <em>
                        @if (selected()) {
                          Unpaid for {{ selected()!.firstName }}
                        } @else {
                          Select a profile
                        }
                      </em>
                    </div>
                  </button>
                  <button type="button" class="pw-kpi" data-tone="violet" (click)="setTab('attendance')">
                    <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
                    <div class="pw-kpi-copy">
                      <span>Attendance</span>
                      <strong>
                        {{ selected() && attendance().length ? familyAttendanceRate() + '%' : '—' }}
                      </strong>
                      <em>
                        @if (selected() && attendance().length) {
                          {{ attendance().length }} events
                        } @else {
                          Presence rate
                        }
                      </em>
                    </div>
                  </button>
                  @if (auth.isStudent()) {
                    <button type="button" class="pw-kpi" data-tone="teal" (click)="setTab('transport')">
                      <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="building" /></span>
                      <div class="pw-kpi-copy">
                        <span>Transport</span>
                        <strong>{{ transport()?.assigned ? transport()!.routeCode || 'Yes' : '—' }}</strong>
                        <em>Route assignment</em>
                      </div>
                    </button>
                  }
                </section>
              }

              @if (selected(); as child) {
                <section class="pw-profile-strip" aria-label="Selected profile">
                  <div class="pw-detail-avatar" aria-hidden="true">
                    {{ (child.firstName[0] || '') + (child.lastName[0] || '') }}
                  </div>
                  <div class="pw-profile-meta">
                    <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                    <span>{{ child.admissionNumber }} · {{ child.relationship }}</span>
                  </div>
                  <div class="pw-profile-side">
                    <span class="pw-pill" [attr.data-tone]="child.status === 'active' ? 'positive' : null">
                      {{ child.status }}
                    </span>
                  </div>
                </section>
                <section class="pw-panel">
                  <header class="pw-panel-head">
                    <div>
                      <h2>Quick links</h2>
                      <p>Jump to the area you need for {{ child.firstName }}</p>
                    </div>
                  </header>
                  <div class="pw-actions">
                    <button type="button" class="pw-button pw-button-secondary" (click)="setTab('fees')">Fees</button>
                    <button type="button" class="pw-button pw-button-secondary" (click)="setTab('exams')">Exams</button>
                    <button type="button" class="pw-button pw-button-secondary" (click)="setTab('attendance')">Attendance</button>
                    <button type="button" class="pw-button pw-button-secondary" (click)="setTab('transport')">Transport</button>
                    <button type="button" class="pw-button pw-button-secondary" (click)="setTab('notices')">Notices</button>
                  </div>
                </section>
              } @else if (!loading()) {
                <section class="pw-panel">
                  <div class="pw-empty">
                    <strong>Select a profile</strong>
                    <p>Fees, learning, and attendance open once a child is selected.</p>
                  </div>
                </section>
              }
            }

            @if (tab() === 'fees') {
              @if (!auth.isStudent()) {
                <section class="pw-panel">
                  <header class="pw-panel-head">
                    <div>
                      <h2>Pay for multiple children</h2>
                      <p>Select open invoices and pay in one checkout</p>
                    </div>
                    <p>{{ openFees().length }} open</p>
                  </header>
                  @if (openFees().length) {
                    <ul class="pw-group-pay-list">
                      @for (fee of openFees(); track fee.id) {
                        <li>
                          <label class="pw-group-pay-row">
                            <input
                              type="checkbox"
                              [checked]="selectedOpenFeeIds().has(fee.id)"
                              (change)="toggleOpenFeeSelection(fee.id, $any($event.target).checked)"
                            />
                            <span>
                              <strong>{{ fee.studentName }} · {{ fee.invoiceNumber }}</strong>
                              <span>
                                {{ fee.description }} · Outstanding
                                {{ formatMoney(fee.outstandingMinor, fee.currency) }}
                              </span>
                            </span>
                          </label>
                        </li>
                      }
                    </ul>
                    <div class="pw-group-pay-actions">
                      <label class="pw-field" style="margin: 0">
                        <span>Payment amount</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          [value]="groupPayAmountMajor()"
                          (input)="onGroupPayAmountInput($any($event.target).value)"
                        />
                      </label>
                      <button
                        type="button"
                        class="pw-button pw-button-primary"
                        [disabled]="busy() || !selectedOpenFeeIds().size"
                        (click)="paySelectedOpenFees()"
                      >
                        {{ busy() ? 'Starting…' : 'Pay selected' }}
                      </button>
    </div>
                  } @else {
                    <div class="pw-empty">
                      <strong>No open invoices</strong>
                      <p>Linked children with outstanding fees will appear here.</p>
                    </div>
                  }
                </section>
              }

              @if (selected(); as child) {
                <section class="pw-profile-strip" aria-label="Selected profile">
                  <div class="pw-detail-avatar" aria-hidden="true">
                    {{ (child.firstName[0] || '') + (child.lastName[0] || '') }}
                  </div>
                  <div class="pw-profile-meta">
                    <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                    <span>{{ child.admissionNumber }} · {{ child.relationship }}</span>
                  </div>
                  <div class="pw-profile-side">
                    <span class="pw-pill" [attr.data-tone]="child.status === 'active' ? 'positive' : null">
                      {{ child.status }}
                    </span>
                  </div>
                </section>

                <section class="pw-panel">
                  <header class="pw-panel-head">
                    <div>
                      <h2>Fees</h2>
                      <p>Invoices and online payment</p>
                    </div>
                    <p>{{ outstandingCount() }} open</p>
                  </header>
                  <div class="pw-table-wrap">
                    <table class="pw-table">
                      <thead>
                        <tr>
                          <th>Invoice</th>
                          <th>Due</th>
                          <th>Issued</th>
                          <th>Status</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (fee of fees(); track fee.id) {
                          <tr>
                            <td>
                              <div class="pw-cell-stack">
                                <strong>{{ fee.invoiceNumber }}</strong>
                                <span>{{ fee.description }}</span>
                              </div>
                            </td>
                            <td>
                              <div class="pw-cell-stack">
                                <strong>{{ formatMoney(feeOutstanding(fee), fee.currency) }}</strong>
                                @if ((fee.paidMinor ?? 0) > 0 && fee.status !== 'paid') {
                                  <span>of {{ formatMoney(fee.amountMinor, fee.currency) }}</span>
                                }
                              </div>
                            </td>
                            <td>{{ formatDate(fee.issuedOn, false) }}</td>
                            <td>
                              <span class="pw-pill" [attr.data-tone]="fee.status === 'paid' ? 'positive' : null">
                                {{ statusLabel(fee.status) }}
                              </span>
                            </td>
                            <td>
                              @if (fee.status !== 'paid' && fee.status !== 'void' && feeOutstanding(fee) > 0) {
                                <button
                                  type="button"
                                  class="pw-button pw-button-secondary"
                                  [disabled]="busy()"
                                  (click)="payFee(fee)"
                                >
                                  {{ busy() ? 'Starting…' : 'Pay online' }}
                                </button>
                              }
                            </td>
                          </tr>
                        } @empty {
                          <tr><td colspan="5" class="pw-table-empty">No fee invoices yet.</td></tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </section>
              } @else if (!loading()) {
                <section class="pw-panel">
                  <div class="pw-empty">
                    <strong>Select a profile</strong>
                    <p>Choose a child on the left to view their fee invoices.</p>
                  </div>
                </section>
              }
            }

            @if (tab() === 'exams') {
              @if (selected(); as child) {
                <section class="pw-profile-strip" aria-label="Selected profile">
                  <div class="pw-detail-avatar" aria-hidden="true">
                    {{ (child.firstName[0] || '') + (child.lastName[0] || '') }}
                  </div>
                  <div class="pw-profile-meta">
                    <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                    <span>{{ child.admissionNumber }} · {{ child.relationship }}</span>
                  </div>
                  <div class="pw-profile-side">
                    <span class="pw-pill" [attr.data-tone]="child.status === 'active' ? 'positive' : null">
                      {{ child.status }}
                    </span>
                  </div>
                </section>

                <section class="pw-panel">
                  <header class="pw-panel-head">
                    <div>
                      <h2>Exam results</h2>
                      <p>Published and provisional scores</p>
                    </div>
                  </header>
                  <div class="pw-table-wrap">
                    <table class="pw-table">
                      <thead>
                        <tr>
                          <th>Paper</th>
                          <th>Score</th>
                          <th>Graded</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (exam of exams(); track exam.id) {
                          <tr>
                            <td>{{ exam.paperTitle }}</td>
                            <td class="pw-score">
                              {{ exam.scoreMarks }} / {{ exam.totalMarks }}
                              ({{ percent(exam.scoreMarks, exam.totalMarks) }}%)
                            </td>
                            <td>{{ formatDate(exam.gradedAt) }}</td>
                            <td>
                              <span class="pw-pill" [attr.data-tone]="exam.locked ? 'positive' : 'warning'">
                                {{ exam.locked ? 'Locked' : 'Provisional' }}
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

                <section class="pw-panel">
                  <header class="pw-panel-head">
                    <div>
                      <h2>Report cards</h2>
                      <p>Issued term summaries</p>
                    </div>
                  </header>
                  <div class="pw-table-wrap">
                    <table class="pw-table">
                      <thead>
                        <tr>
                          <th>Period</th>
                          <th>Average</th>
                          <th>Grade</th>
                          <th>Issued</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (card of reportCards(); track card.id) {
                          <tr>
                            <td>{{ card.periodName }}</td>
                            <td>{{ card.averagePercent }}%</td>
                            <td>{{ card.gradeLabel }}</td>
                            <td>{{ formatDate(card.issuedAt) }}</td>
                          </tr>
                        } @empty {
                          <tr><td colspan="4" class="pw-table-empty">No report cards yet.</td></tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </section>

                <section class="pw-panel">
                  <header class="pw-panel-head">
                    <div>
                      <h2>Assignments</h2>
                      <p>Submit coursework for this student</p>
                    </div>
                  </header>
                  <div class="pw-table-wrap">
                    <table class="pw-table">
                      <thead>
                        <tr>
                          <th>Assignment</th>
                          <th>Course</th>
                          <th>Due</th>
                          <th>Status</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (row of assignments(); track row.id) {
                          <tr>
                            <td>{{ row.title }}</td>
                            <td>{{ row.courseTitle }}</td>
                            <td>{{ row.dueAt ? formatDate(row.dueAt) : '—' }}</td>
                            <td>{{ assignmentStatus(row) }}</td>
                            <td>
                              @if (!row.submissionStatus || row.submissionStatus === 'returned') {
                                <button
                                  type="button"
                                  class="pw-button pw-button-secondary"
                                  (click)="submitAssignment(row)"
                                  [disabled]="busy()"
                                >
                                  Submit
                                </button>
                              }
                            </td>
                          </tr>
                        } @empty {
                          <tr><td colspan="5" class="pw-table-empty">No assignments yet.</td></tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </section>

                <section class="pw-panel">
                  <header class="pw-panel-head">
                    <div>
                      <h2>CBT sessions</h2>
                      <p>Open computer-based tests</p>
                    </div>
                  </header>
                  @if (activeCbt(); as attempt) {
                    <div class="pw-inset">
                      <p class="pw-hint">
                        Taking {{ attempt.paperTitle }} · deadline
                        {{ formatDate(attempt.closesAt) }}
                      </p>
                      @for (question of attempt.questions; track question.id) {
                        <label class="pw-field">
                          <span>{{ question.prompt }} ({{ question.marks }} marks)</span>
                          <input
                            [value]="cbtAnswers()[question.id] || ''"
                            (input)="setCbtAnswer(question.id, $any($event.target).value || '')"
                          />
                        </label>
                      }
                      <div class="pw-actions">
                        <button type="button" class="pw-button pw-button-secondary" (click)="autosaveCbt()" [disabled]="busy()">
                          Save
                        </button>
                        <button type="button" class="pw-button pw-button-primary" (click)="submitCbt()" [disabled]="busy()">
                          Submit attempt
                        </button>
                      </div>
                    </div>
                  } @else {
                    <div class="pw-table-wrap">
                      <table class="pw-table">
                        <thead>
                          <tr>
                            <th>Paper</th>
                            <th>Closes</th>
                            <th>Duration</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (session of cbtSessions(); track session.id) {
                            <tr>
                              <td>{{ session.paperTitle }}</td>
                              <td>{{ formatDate(session.closesAt) }}</td>
                              <td>{{ session.durationMinutes }} min</td>
                              <td>
                                @if (session.submitted) {
                                  Submitted
                                } @else {
                                  <button
                                    type="button"
                                    class="pw-button pw-button-primary"
                                    (click)="startCbt(session)"
                                    [disabled]="busy()"
                                  >
                                    Start
                                  </button>
                                }
                              </td>
                            </tr>
                          } @empty {
                            <tr><td colspan="4" class="pw-table-empty">No open CBT sessions.</td></tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                </section>
              } @else if (!loading()) {
                <section class="pw-panel">
                  <div class="pw-empty">
                    <strong>Select a profile</strong>
                    <p>Choose a child on the left to view exams, report cards, and CBT.</p>
                  </div>
                </section>
              }
            }

            @if (tab() === 'attendance') {
              @if (selected(); as child) {
                <section class="pw-profile-strip" aria-label="Selected profile">
                  <div class="pw-detail-avatar" aria-hidden="true">
                    {{ (child.firstName[0] || '') + (child.lastName[0] || '') }}
                  </div>
                  <div class="pw-profile-meta">
                    <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                    <span>{{ child.admissionNumber }} · {{ child.relationship }}</span>
                  </div>
                  <div class="pw-profile-side">
                    <span class="pw-pill" [attr.data-tone]="child.status === 'active' ? 'positive' : null">
                      {{ child.status }}
                    </span>
                  </div>
                </section>

                <section class="pw-panel">
                  <header class="pw-panel-head">
                    <div>
                      <h2>Attendance</h2>
                      <p>Recent presence events</p>
                    </div>
                    <p>{{ attendance().length ? familyAttendanceRate() + '%' : '—' }}</p>
                  </header>
                  <div class="pw-table-wrap">
                    <table class="pw-table">
                      <thead>
                        <tr>
                          <th>Event</th>
                          <th>When</th>
                          <th>Geofence</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (event of attendance(); track event.id) {
                          <tr>
                            <td>{{ statusLabel(event.eventType) }}</td>
                            <td>{{ formatDate(event.occurredAt) }}</td>
                            <td>
                              {{ event.withinGeofence == null ? '—' : event.withinGeofence ? 'Inside' : 'Outside' }}
                            </td>
                          </tr>
                        } @empty {
                          <tr><td colspan="3" class="pw-table-empty">No attendance events yet.</td></tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </section>
              } @else if (!loading()) {
                <section class="pw-panel">
                  <div class="pw-empty">
                    <strong>Select a profile</strong>
                    <p>Choose a child on the left to view attendance.</p>
                  </div>
                </section>
              }
            }

            @if (tab() === 'transport') {
              @if (selected(); as child) {
                <section class="pw-profile-strip" aria-label="Selected profile">
                  <div class="pw-detail-avatar" aria-hidden="true">
                    {{ (child.firstName[0] || '') + (child.lastName[0] || '') }}
                  </div>
                  <div class="pw-profile-meta">
                    <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                    <span>{{ child.admissionNumber }} · {{ child.relationship }}</span>
                  </div>
                  <div class="pw-profile-side">
                    <span
                      class="pw-pill"
                      [attr.data-tone]="transport()?.assigned ? 'positive' : 'warning'"
                    >
                      {{ transport()?.assigned ? 'Assigned' : 'Not assigned' }}
                    </span>
                  </div>
                </section>

                <section class="pw-panel">
                  <header class="pw-panel-head">
                    <div>
                      <h2>School transport</h2>
                      <p>Route and pickup details from the school</p>
                    </div>
                  </header>
                  @if (transport()?.assigned) {
                    <div class="pw-table-wrap">
                      <table class="pw-table">
                        <tbody>
                          <tr>
                            <th scope="row">Route</th>
                            <td>{{ transport()!.routeCode }} · {{ transport()!.routeName }}</td>
                          </tr>
                          <tr>
                            <th scope="row">Departure</th>
                            <td>{{ transport()!.departureTime || '—' }}</td>
                          </tr>
                          <tr>
                            <th scope="row">Vehicle</th>
                            <td>
                              @if (transport()!.vehicleLabel || transport()!.vehiclePlate) {
                                {{ transport()!.vehicleLabel || 'Bus' }}
                                @if (transport()!.vehiclePlate) {
                                  · {{ transport()!.vehiclePlate }}
                                }
                              } @else {
                                —
                              }
                            </td>
                          </tr>
                          <tr>
                            <th scope="row">Pickup point</th>
                            <td>{{ transport()!.pickupPoint || 'As advised by school' }}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  } @else {
                    <div class="pw-empty">
                      <strong>No active route</strong>
                      <p>The school has not assigned an active transport route for this profile yet.</p>
                    </div>
                  }
                </section>
              } @else if (!loading()) {
                <section class="pw-panel">
                  <div class="pw-empty">
                    <strong>Select a profile</strong>
                    <p>Choose a child on the left to view transport.</p>
                  </div>
                </section>
              }
            }

            @if (tab() === 'admissions') {
              <section class="pw-panel">
                <header class="pw-panel-head">
                  <div>
                    <h2>New application</h2>
                    <p>Submitted applications are reviewed by the school admissions desk.</p>
                  </div>
                </header>
                <div class="pw-form">
                  <label class="pw-field">
                    <span>Campus</span>
                    <select [value]="admissionBranchId()" (change)="admissionBranchId.set($any($event.target).value)">
                      <option value="">Select branch</option>
                      @for (branch of admissionBranches(); track branch.id) {
                        <option [value]="branch.id">{{ branch.name }}</option>
                      }
                    </select>
                  </label>
                  <section class="pw-form-grid">
                    <label class="pw-field"><span>Applicant first name</span><input [value]="admissionFirstName()" (input)="admissionFirstName.set($any($event.target).value)" /></label>
                    <label class="pw-field"><span>Applicant last name</span><input [value]="admissionLastName()" (input)="admissionLastName.set($any($event.target).value)" /></label>
                    <label class="pw-field"><span>Date of birth</span><input type="date" [value]="admissionDob()" (input)="admissionDob.set($any($event.target).value)" /></label>
                    <label class="pw-field"><span>Guardian name</span><input [value]="admissionGuardianName()" (input)="admissionGuardianName.set($any($event.target).value)" /></label>
                    <label class="pw-field"><span>Guardian email</span><input type="email" [value]="admissionGuardianEmail()" (input)="admissionGuardianEmail.set($any($event.target).value)" /></label>
                    <label class="pw-field"><span>Guardian phone</span><input [value]="admissionGuardianPhone()" (input)="admissionGuardianPhone.set($any($event.target).value)" /></label>
                  </section>
                  <label class="pw-field"><span>Notes</span><textarea rows="3" [value]="admissionNotes()" (input)="admissionNotes.set($any($event.target).value)"></textarea></label>
                  <button type="button" class="pw-button pw-button-primary" [disabled]="busy() || !canSubmitAdmission()" (click)="submitAdmission()">Submit application</button>
                </div>
              </section>
              <section class="pw-panel">
                <header class="pw-panel-head"><div><h2>Your applications</h2></div><p>{{ myAdmissions().length }}</p></header>
                <ul class="pw-notice-list">
                  @for (app of myAdmissions(); track app.id) {
                    <li>
                      <strong>{{ app.applicantFirstName }} {{ app.applicantLastName }}</strong>
                      <span class="pw-pill">{{ app.status }}</span>
                      <em>{{ formatDate(app.createdAt) }}</em>
                    </li>
                  } @empty {
                    <li><span>No submissions yet.</span></li>
                  }
                </ul>
              </section>
            }

            @if (tab() === 'notices') {
              <section class="pw-panel">
                <header class="pw-panel-head">
                  <div>
                    <h2>School notices</h2>
                    <p>Updates from the campus</p>
                  </div>
                  <p>{{ notices().length }}</p>
                </header>
                @if (notices().length) {
                  <ul class="pw-notice-list">
                    @for (notice of notices(); track notice.id) {
                      <li>
                        <strong>{{ notice.title }}</strong>
                        <span>{{ notice.bodyText }}</span>
                        <em>{{ formatDate(notice.publishedAt) }}</em>
                      </li>
                    }
                  </ul>
                } @else {
                  <div class="pw-empty">
                    <strong>No notices yet</strong>
                    <p>When the school publishes updates, they will appear here.</p>
                  </div>
                }
              </section>
            }
          </div>
        </div>
      </div>
    </pw-frame>
  `,
})
export class HomeComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly paystackCheckout = inject(PaystackCheckoutService);
  readonly auth = inject(AuthService);
  readonly branding = inject(BrandingService);
  private readonly brandingLoader = inject(TenantBrandingLoader);
  private readonly confirm = inject(ConfirmService);

  readonly tab = signal<FamilyTabId>('home');

  readonly navFlags = computed(() => ({
    admissions: !this.auth.isStudent(),
  }));

  readonly navItems = computed(() => filterFamilyNav(this.navFlags()));

  readonly activeNavItem = computed(() => this.navItems().find((item) => item.id === this.tab()));
  readonly children = signal<FamilyChild[]>([]);
  readonly notices = signal<Notice[]>([]);
  readonly selected = signal<FamilyChild | null>(null);
  readonly fees = signal<FeeInvoice[]>([]);
  readonly openFees = signal<FamilyOpenFee[]>([]);
  readonly selectedOpenFeeIds = signal(new Set<string>());
  readonly groupPayAmountMajor = signal(0);
  readonly exams = signal<ExamResult[]>([]);
  readonly reportCards = signal<FamilyReportCard[]>([]);
  readonly assignments = signal<FamilyAssignment[]>([]);
  readonly cbtSessions = signal<FamilyCbtSession[]>([]);
  readonly activeCbt = signal<{
    attemptId: string;
    paperTitle: string;
    closesAt: string;
    questions: Array<{ id: string; prompt: string; marks: number }>;
  } | null>(null);
  readonly cbtAnswers = signal<Record<string, string>>({});
  readonly attendance = signal<AttendanceEvent[]>([]);
  readonly transport = signal<FamilyTransport | null>(null);
  readonly error = signal('');
  readonly paymentNotice = signal('');
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly admissionBranches = signal<AdmissionBranch[]>([]);
  readonly myAdmissions = signal<FamilyAdmissionApplication[]>([]);
  readonly admissionBranchId = signal('');
  readonly admissionFirstName = signal('');
  readonly admissionLastName = signal('');
  readonly admissionDob = signal('');
  readonly admissionGuardianName = signal('');
  readonly admissionGuardianEmail = signal('');
  readonly admissionGuardianPhone = signal('');
  readonly admissionNotes = signal('');
  readonly studentOpenFeesCount = signal(0);

  readonly selectedOpenOutstandingMinor = computed(() =>
    this.openFees()
      .filter((fee) => this.selectedOpenFeeIds().has(fee.id))
      .reduce((sum, fee) => sum + fee.outstandingMinor, 0),
  );
  readonly todayLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  get greeting() {
    const hour = new Date().getHours();
    const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const first = this.auth.user()?.displayName?.trim().split(/\s+/)[0];
    return first ? `${part}, ${first}` : part;
  }

  get tabTitle() {
    return familyPageTitle(this.tab(), this.activeNavItem(), this.greeting);
  }

  get tabSubtitle() {
    return familyPageSubtitle(this.tab(), this.activeNavItem(), this.auth.isStudent());
  }

  get accountHint() {
    if (this.auth.isStudent()) {
      return this.auth.user()?.admissionNumber || 'Student account';
    }
    return this.auth.user()?.email || this.auth.tenantHost() || 'Parent account';
  }

  familyAttendanceRate() {
    const events = this.attendance();
    if (!events.length) {
      return 0;
    }
    const present = events.filter((event) => event.eventType === 'check_in' || event.eventType === 'late').length;
    return Math.round((present / events.length) * 1000) / 10;
  }

  ngOnInit() {
    void this.brandingLoader.refreshFromSession();
    const requestedTab = this.route.snapshot.queryParamMap.get('tab');
    if (isFamilyTabId(requestedTab) && this.navItems().some((item) => item.id === requestedTab)) {
      this.tab.set(requestedTab);
    }
    this.loading.set(true);
    this.http.get<FamilyChild[]>(`${API_BASE}/family/children`).subscribe({
      next: (rows) => {
        this.children.set(rows);
        this.loading.set(false);
        if (rows[0]) {
          this.selectChild(rows[0]);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message ?? 'Failed to load children');
      },
    });
    this.http.get<Notice[]>(`${API_BASE}/family/notices`).subscribe({
      next: (rows) => this.notices.set(rows),
      error: () => this.notices.set([]),
    });
    this.loadOpenFees();
    this.http.get<AdmissionBranch[]>(`${API_BASE}/family/admission-branches`).subscribe({
      next: (rows) => {
        this.admissionBranches.set(rows);
        if (rows[0] && !this.admissionBranchId()) {
          this.admissionBranchId.set(rows[0].id);
        }
      },
      error: () => this.admissionBranches.set([]),
    });
    if (!this.auth.isStudent()) {
      this.loadMyAdmissions();
    }
    this.verifyReturnPayment();
  }

  loadMyAdmissions() {
    this.http.get<FamilyAdmissionApplication[]>(`${API_BASE}/family/admissions`).subscribe({
      next: (rows) => this.myAdmissions.set(rows),
      error: () => this.myAdmissions.set([]),
    });
  }

  canSubmitAdmission() {
    return Boolean(
      this.admissionBranchId() &&
      this.admissionFirstName().trim() &&
      this.admissionLastName().trim() &&
      this.admissionGuardianName().trim() &&
      this.admissionGuardianEmail().trim(),
    );
  }

  submitAdmission() {
    if (!this.canSubmitAdmission()) {
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/family/admissions`, {
        branchId: this.admissionBranchId(),
        applicantFirstName: this.admissionFirstName().trim(),
        applicantLastName: this.admissionLastName().trim(),
        dateOfBirth: this.admissionDob() || undefined,
        guardianName: this.admissionGuardianName().trim(),
        guardianEmail: this.admissionGuardianEmail().trim(),
        guardianPhone: this.admissionGuardianPhone().trim() || undefined,
        notes: this.admissionNotes().trim() || undefined,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.admissionNotes.set('');
          this.loadMyAdmissions();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Application submit failed');
        },
      });
  }

  loadOpenFees() {
    this.http.get<FamilyOpenFee[]>(`${API_BASE}/family/fees/open`).subscribe({
      next: (rows) => {
        this.openFees.set(rows);
        if (this.auth.isStudent()) {
          this.studentOpenFeesCount.set(rows.length);
        }
        const ids = new Set(rows.map((row) => row.id));
        this.selectedOpenFeeIds.set(ids);
        this.syncGroupPayAmountFromSelection();
      },
      error: () => {
        this.openFees.set([]);
        this.selectedOpenFeeIds.set(new Set());
        this.groupPayAmountMajor.set(0);
      },
    });
  }

  toggleOpenFeeSelection(invoiceId: string, checked: boolean) {
    const next = new Set(this.selectedOpenFeeIds());
    if (checked) {
      next.add(invoiceId);
    } else {
      next.delete(invoiceId);
    }
    this.selectedOpenFeeIds.set(next);
    this.syncGroupPayAmountFromSelection();
  }

  syncGroupPayAmountFromSelection() {
    const minor = this.selectedOpenOutstandingMinor();
    this.groupPayAmountMajor.set(minor > 0 ? Math.round(minor / 100) : 0);
  }

  onGroupPayAmountInput(raw: string) {
    this.groupPayAmountMajor.set(Number(raw) || 0);
  }

  paySelectedOpenFees() {
    const email = this.auth.user()?.email;
    const invoiceIds = [...this.selectedOpenFeeIds()];
    if (!email || !invoiceIds.length) {
      this.error.set('Missing Account Email For Checkout');
      return;
    }
    const amountMajor = this.groupPayAmountMajor();
    this.busy.set(true);
    this.error.set('');
    this.http
      .post<{
        authorizationUrl?: string;
        accessCode?: string;
        reference: string;
        publicKey?: string;
      }>(`${API_BASE}/family/payments/fees/group-checkout`, {
        invoiceIds,
        payerEmail: email,
        ...(amountMajor > 0 ? { amountMinor: Math.round(amountMajor * 100) } : {}),
        callbackUrl: `${window.location.origin}${window.location.pathname}`,
      })
      .subscribe({
        next: (result) => {
          void this.completeInlineCheckout(result);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Group Checkout Failed');
        },
      });
  }

  outstandingCount() {
    return this.fees().filter((fee) => fee.status !== 'paid' && fee.status !== 'void').length;
  }

  formatMoney(amountMinor: number, currency = 'NGN') {
    const code = (currency || 'NGN').toUpperCase();
    try {
      return new Intl.NumberFormat('en-NG', {
        style: 'currency',
        currency: code,
        maximumFractionDigits: 0,
        minimumFractionDigits: 0,
      }).format(Math.round(amountMinor / 100));
    } catch {
      return `${Math.round(amountMinor / 100)} ${code}`;
    }
  }

  formatDate(value: string, withTime = true) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      ...(withTime ? { timeStyle: 'short' as const } : {}),
    }).format(date);
  }

  statusLabel(value: string) {
    return value.replace(/_/g, ' ');
  }

  setTab(next: FamilyTabId, event?: Event) {
    event?.preventDefault();
    this.tab.set(next);
    if (next !== 'home' && next !== 'notices') {
      const child = this.selected() || this.children()[0];
      if (child && this.selected()?.studentId !== child.studentId) {
        this.selectChild(child);
      }
    }
    void this.router.navigate([], {
      queryParams: { tab: next === 'home' ? null : next },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  percent(score: number, total: number) {
    if (!total) {
      return 0;
    }
    return Math.round((score / total) * 100);
  }

  assignmentStatus(row: FamilyAssignment) {
    if (!row.submissionStatus) {
      return 'Not submitted';
    }
    if (row.scoreMarks != null) {
      return `${row.submissionStatus} (${row.scoreMarks})`;
    }
    return row.submissionStatus;
  }

  selectChild(child: FamilyChild) {
    this.selected.set(child);
    this.activeCbt.set(null);
    this.cbtAnswers.set({});
    this.http.get<FeeInvoice[]>(`${API_BASE}/family/children/${child.studentId}/fees`).subscribe({
      next: (rows) => this.fees.set(rows),
      error: () => this.fees.set([]),
    });
    this.http.get<ExamResult[]>(`${API_BASE}/family/children/${child.studentId}/exams`).subscribe({
      next: (rows) => this.exams.set(rows),
      error: () => this.exams.set([]),
    });
    this.http
      .get<FamilyReportCard[]>(`${API_BASE}/family/children/${child.studentId}/report-cards`)
      .subscribe({
        next: (rows) => this.reportCards.set(rows),
        error: () => this.reportCards.set([]),
      });
    this.http
      .get<FamilyAssignment[]>(`${API_BASE}/family/children/${child.studentId}/assignments`)
      .subscribe({
        next: (rows) => this.assignments.set(rows),
        error: () => this.assignments.set([]),
      });
    this.http
      .get<FamilyCbtSession[]>(`${API_BASE}/family/children/${child.studentId}/cbt/sessions`)
      .subscribe({
        next: (rows) => this.cbtSessions.set(rows),
        error: () => this.cbtSessions.set([]),
      });
    this.http
      .get<AttendanceEvent[]>(`${API_BASE}/family/children/${child.studentId}/attendance`)
      .subscribe({
        next: (rows) => this.attendance.set(rows),
        error: () => this.attendance.set([]),
      });
    this.http
      .get<FamilyTransport>(`${API_BASE}/family/children/${child.studentId}/transport`)
      .subscribe({
        next: (row) => this.transport.set(row),
        error: () =>
          this.transport.set({ assigned: false, studentId: child.studentId }),
      });
  }

  submitAssignment(row: FamilyAssignment) {
    const child = this.selected();
    if (!child) {
      return;
    }
    const bodyText = window.prompt(`Submission for ${row.title}`, '');
    if (bodyText == null || !bodyText.trim()) {
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/family/lms/submissions`, {
        assignmentId: row.id,
        studentId: child.studentId,
        bodyText: bodyText.trim(),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.paymentNotice.set('Assignment submitted.');
          this.selectChild(child);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Assignment submission failed');
        },
      });
  }

  startCbt(session: FamilyCbtSession) {
    const child = this.selected();
    if (!child) {
      return;
    }
    this.busy.set(true);
    this.http
      .post<{
        attemptId: string;
        serverDeadlineAt: string;
        paper: { title: string; questions: Array<{ id: string; prompt: string; marks: number }> };
      }>(`${API_BASE}/family/cbt/attempts/start`, {
        sessionId: session.id,
        studentId: child.studentId,
      })
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.activeCbt.set({
            attemptId: result.attemptId,
            paperTitle: result.paper.title,
            closesAt: result.serverDeadlineAt,
            questions: result.paper.questions,
          });
          this.cbtAnswers.set({});
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Could not start CBT');
        },
      });
  }

  setCbtAnswer(questionId: string, value: string) {
    this.cbtAnswers.update((current) => ({ ...current, [questionId]: value }));
  }

  autosaveCbt() {
    const attempt = this.activeCbt();
    if (!attempt) {
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/family/cbt/attempts/${attempt.attemptId}/autosave`, {
        answers: this.cbtAnswers(),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.paymentNotice.set('Answers saved.');
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Autosave failed');
        },
      });
  }

  async submitCbt() {
    const attempt = this.activeCbt();
    const child = this.selected();
    if (!attempt || !child) {
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Submit exam?',
      message: 'Once submitted, you cannot change answers for this attempt.',
      confirmLabel: 'Submit exam',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/family/cbt/attempts/${attempt.attemptId}/submit`, {
        answers: this.cbtAnswers(),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.activeCbt.set(null);
          this.paymentNotice.set('CBT attempt submitted.');
          this.selectChild(child);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'CBT submit failed');
        },
      });
  }

  feeOutstanding(fee: Pick<FeeInvoice, 'amountMinor' | 'paidMinor' | 'outstandingMinor'>) {
    if (fee.outstandingMinor != null) {
      return Math.max(0, Number(fee.outstandingMinor));
    }
    return Math.max(0, Number(fee.amountMinor || 0) - Number(fee.paidMinor || 0));
  }

  payFee(fee: FeeInvoice) {
    const email = this.auth.user()?.email;
    if (!email) {
      this.error.set('Missing account email for checkout');
      return;
    }
    if (this.feeOutstanding(fee) <= 0) {
      this.error.set('Invoice has no outstanding balance');
      return;
    }
    this.busy.set(true);
    this.http
      .post<{
        authorizationUrl?: string;
        accessCode?: string;
        reference: string;
        publicKey?: string;
      }>(`${API_BASE}/family/payments/fees/checkout`, {
        invoiceId: fee.id,
        payerEmail: email,
        callbackUrl: `${window.location.origin}${window.location.pathname}?tab=fees`,
      })
      .subscribe({
        next: (result) => {
          void this.completeInlineCheckout(result);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Checkout failed');
        },
      });
  }

  private async completeInlineCheckout(result: {
    authorizationUrl?: string;
    accessCode?: string;
    reference: string;
    publicKey?: string;
  }) {
    const outcome = await this.paystackCheckout.open({
      accessCode: result.accessCode,
      authorizationUrl: result.authorizationUrl,
      reference: result.reference,
      publicKey: result.publicKey,
    });
    if (outcome.status === 'redirected') {
      this.busy.set(false);
      this.paymentNotice.set('Continue payment in Paystack. We will verify when you return.');
      return;
    }
    if (outcome.status !== 'success') {
      this.busy.set(false);
      if (outcome.status === 'cancelled') {
        this.error.set('Checkout was cancelled');
      } else {
        this.error.set(outcome.message || 'Checkout failed');
      }
      return;
    }
    this.verifyFamilyReference(outcome.reference);
  }

  private verifyFamilyReference(reference: string, attempt = 0) {
    this.busy.set(true);
    this.http.post(`${API_BASE}/family/payments/fees/verify`, { reference }).subscribe({
      next: () => {
        this.busy.set(false);
        this.paymentNotice.set('Payment verified successfully.');
        const child = this.selected();
        if (child) {
          this.selectChild(child);
        }
        if (!this.auth.isStudent()) {
          this.loadOpenFees();
        }
        this.selectedOpenFeeIds.set(new Set());
        void this.router.navigate([], {
          queryParams: { reference: null, trxref: null, tab: 'fees' },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      },
      error: (err) => {
        const message = err?.error?.message ?? 'Payment completed but verification failed';
        const retryable =
          attempt < 2 && /not successful|pending|processing|ongoing/i.test(String(message));
        if (retryable) {
          window.setTimeout(() => this.verifyFamilyReference(reference, attempt + 1), 1500);
          return;
        }
        this.busy.set(false);
        this.error.set(message);
      },
    });
  }

  get initials() {
    const name = this.auth.user()?.displayName?.trim() || 'FA';
    const parts = name.split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase();
  }

  async logout() {
    const ok = await this.confirm.ask({
      title: 'Sign out?',
      message: 'You will need to sign in again to view family records.',
      confirmLabel: 'Sign out',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    void this.auth.logout();
  }

  private verifyReturnPayment() {
    const params = this.route.snapshot.queryParamMap;
    const reference = params.get('reference') || params.get('trxref');
    if (!reference) {
      return;
    }
    this.tab.set('fees');
    this.verifyFamilyReference(reference);
  }
}
