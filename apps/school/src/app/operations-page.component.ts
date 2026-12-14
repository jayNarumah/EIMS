import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ConfirmService,
  GeofenceMapComponent,
  IconComponent,
  ModalComponent,
  PageHeaderComponent,
  PaystackCheckoutService,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { InstitutionProfileService } from './institution-profile.service';
import { BranchContextService } from './branch-context.service';
import { LEDGER_ACCOUNTS, autoRef, slugifyCode } from './form-helpers';

interface AttendanceEvent {
  id: string;
  branchId: string;
  eventType: string;
  occurredAt: string;
  withinGeofence: boolean | null;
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
  branchId: string;
}

interface PayrollRun {
  id: string;
  periodLabel: string;
  status: string;
  totalNetMinor: number;
  branchId: string;
}

interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  quantityOnHand: number;
  branchId: string;
}

interface TransportVehicle {
  id: string;
  plateNumber: string;
  label: string;
  capacity: number;
  active: boolean;
}

interface TransportRoute {
  id: string;
  code: string;
  name: string;
  vehicleLabel: string | null;
  departureTime: string | null;
  assignedCount: number;
}

interface TransportAssignment {
  id: string;
  routeId: string;
  routeCode: string;
  routeName: string;
  departureTime: string | null;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  pickupPoint: string | null;
  vehicleLabel: string | null;
  vehiclePlate: string | null;
  active: boolean;
}

interface GeofenceZone {
  id: string;
  name: string;
  branchId: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

interface FeeStructure {
  id: string;
  code: string;
  name: string;
  amountMinor: number;
  frequency: string;
}

interface ExpenseClaim {
  id: string;
  description: string;
  amountMinor: number;
  status: string;
}

interface JournalEntry {
  id: string;
  entryNumber: string;
  memo: string | null;
  debitMinor: number;
  creditMinor: number;
  postedOn: string;
}

interface BankStatementRow {
  id: string;
  branchId: string;
  accountCode: string;
  statementDate: string;
  reference: string;
  openingBalanceMinor: number;
  closingBalanceMinor: number;
  currency: string;
  status: string;
  lineCount: number;
  matchedCount: number;
}

interface BankStatementLine {
  id: string;
  lineDate: string;
  description: string;
  amountMinor: number;
  externalRef: string | null;
  matchedJournalEntryId: string | null;
  matchedAt: string | null;
}

interface BankStatementDetail extends BankStatementRow {
  reconciledAt: string | null;
  createdAt: string;
  lines: BankStatementLine[];
}

interface PayslipRow {
  id: string;
  runId: string;
  staffName: string;
  grossMinor: number;
  taxMinor: number;
  netMinor: number;
  currency: string;
}

interface StudentOption {
  id: string;
  admissionNumber: string;
  firstName: string;
  lastName: string;
  homeBranchId?: string;
}

interface StaffOption {
  id: string;
  displayName: string;
  email: string;
  homeBranchId: string | null;
}

type OperationsModal =
  | 'attendance'
  | 'geofence'
  | 'invoice'
  | 'structure'
  | 'expense'
  | 'journal'
  | 'payroll'
  | 'inventory'
  | 'movement'
  | 'vehicle'
  | 'route'
  | 'transportAssign'
  | null;

@Component({
  selector: 'pw-operations-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, IconComponent, ModalComponent, GeofenceMapComponent, RouterLink],
  styles: [
    `
      .pw-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 12px;
      }
      .pw-list li {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 14px;
        border: 1px solid var(--pw-border, #e2e8f0);
        border-radius: 10px;
      }
      .pw-att-overview {
        margin-bottom: 16px;
      }
      .pw-att-insights {
        display: grid;
        grid-template-columns: minmax(220px, 280px) 1fr;
        gap: 24px;
        margin-top: 4px;
        align-items: center;
      }
      @media (max-width: 900px) {
        .pw-att-insights {
          grid-template-columns: 1fr;
        }
      }
      .pw-donut-wrap {
        display: grid;
        place-items: center;
        gap: 14px;
        padding: 8px 0;
      }
      .pw-donut {
        width: 168px;
        height: 168px;
        border-radius: 999px;
        display: grid;
        place-items: center;
        background: conic-gradient(
          #2f6b3c 0 var(--present-end),
          #c2410c var(--present-end) var(--absent-end),
          #ca8a04 var(--absent-end) 100%
        );
      }
      .pw-donut-hole {
        width: 104px;
        height: 104px;
        border-radius: 999px;
        background: var(--pw-surface, #fff);
        display: grid;
        place-items: center;
        text-align: center;
        font-size: 12px;
        color: var(--pw-secondary);
      }
      .pw-donut-hole strong {
        display: block;
        font-size: 26px;
        line-height: 1.1;
        color: var(--pw-fg, inherit);
      }
      .pw-legend {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 14px;
        font-size: 12px;
        color: var(--pw-secondary);
      }
      .pw-legend i {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-radius: 999px;
        margin-right: 6px;
      }
      .pw-trend {
        min-height: 180px;
        padding: 4px 4px 0;
      }
      .pw-trend svg {
        width: 100%;
        height: 160px;
      }
      .pw-period-tabs {
        display: inline-flex;
        gap: 6px;
        margin-bottom: 4px;
      }
      .pw-geofence-empty {
        min-height: 260px;
        border-radius: 16px;
        border: 1px dashed var(--pw-separator);
        display: grid;
        place-items: center;
        text-align: center;
        padding: 1.5rem;
        color: var(--pw-secondary);
        background: color-mix(in srgb, var(--pw-fill, #f5f5f5) 60%, transparent);
      }
      .pw-att-record {
        margin-top: 16px;
      }
    `,
  ],
  template: `
    <pw-page-header
      [crumbs]="opsCrumbs()"
      [title]="opsTitle()"
      [subtitle]="opsSubtitle()"
    >
      <span class="pw-pill">{{ todayLabel }}</span>
    </pw-page-header>

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }
    @if (branches.selected(); as branch) {
      <p class="pw-hint" style="margin: 0 6px 12px">
        Working in <strong>{{ branch.name }}</strong>
        @if (branches.hasMultiple()) {
          · switch campus from the sidebar
        }
      </p>
    }

    <div class="pw-tabs" role="tablist" aria-label="Operations areas">
      @if (auth.hasPermission('attendance.records.view') || auth.hasPermission('attendance.students.record')) {
        <a class="pw-tab" routerLink="/attendance">Attendance</a>
      }
      @if (
        institution.financeOps() &&
        (auth.hasPermission('expenses.claims.view') ||
          auth.hasPermission('accounting.journals.view') ||
          auth.hasPermission('accounting.journals.manage') ||
          auth.hasPermission('accounting.bank_recon.view') ||
          auth.hasPermission('accounting.bank_recon.manage') ||
          auth.hasPermission('payroll.runs.view') ||
          auth.hasPermission('payroll.runs.manage') ||
          auth.hasPermission('payroll.payslips.view'))
      ) {
        <button type="button" class="pw-tab" [class.is-active]="opsTab() === 'finance'" (click)="opsTab.set('finance')">
          Finance
        </button>
      }
      @if (auth.hasPermission('ops.inventory.view') || auth.hasPermission('ops.inventory.manage')) {
        <button type="button" class="pw-tab" [class.is-active]="opsTab() === 'inventory'" (click)="opsTab.set('inventory')">
          Inventory
        </button>
      }
      @if (auth.hasPermission('ops.transport.view') || auth.hasPermission('ops.transport.manage')) {
        <button type="button" class="pw-tab" [class.is-active]="opsTab() === 'transport'" (click)="opsTab.set('transport')">
          Transport
        </button>
      }
    </div>

    @if (opsTab() === 'attendance' && (auth.hasPermission('attendance.records.view') || auth.hasPermission('attendance.students.record'))) {
      <section class="pw-ops-split pw-att-overview" aria-label="Attendance overview">
        <div class="pw-stat-stack">
          <article class="pw-stat-card" data-tone="positive">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="people" /></span>
            <div>
              <span>Present</span>
              <strong>{{ periodCount('check_in') }}</strong>
            </div>
            <span>{{ periodPct('check_in') }}%</span>
          </article>
          <article class="pw-stat-card" data-tone="danger">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="bubble" /></span>
            <div>
              <span>Absent</span>
              <strong>{{ periodCount('absent') }}</strong>
            </div>
            <span>{{ periodPct('absent') }}%</span>
          </article>
          <article class="pw-stat-card" data-tone="warning">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="sun" /></span>
            <div>
              <span>Late</span>
              <strong>{{ periodCount('late') }}</strong>
            </div>
            <span>{{ periodPct('late') }}%</span>
          </article>
        </div>
        <div class="pw-panel">
          <header class="pw-panel-head">
            <h2>Campus geofence</h2>
            <p>{{ geofences().length }} zone(s) · {{ todayLabel }}</p>
          </header>
          @if (geofences()[0]; as zone) {
            <pw-geofence-map
              [latitude]="zone.latitude"
              [longitude]="zone.longitude"
              [radiusMeters]="zone.radiusMeters"
              [label]="zone.name || branches.selected()?.name || 'Campus'"
              [ariaLabel]="'Geofence map for ' + (zone.name || 'campus')"
              [height]="300"
            />
          } @else {
            <div class="pw-geofence-empty">
              <div>
                <strong>No geofence configured</strong>
                <p>Add a zone to validate attendance against the campus location.</p>
              </div>
            </div>
          }
        </div>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Attendance insights</h2>
          <div class="pw-period-tabs">
            <button type="button" class="pw-tab" [class.is-active]="attPeriod() === 'today'" (click)="attPeriod.set('today')">
              Today
            </button>
            <button type="button" class="pw-tab" [class.is-active]="attPeriod() === 'week'" (click)="attPeriod.set('week')">
              This Week
            </button>
            <button type="button" class="pw-tab" [class.is-active]="attPeriod() === 'month'" (click)="attPeriod.set('month')">
              This Month
            </button>
          </div>
        </header>
        @if (periodEvents().length) {
          <div class="pw-att-insights">
            <div class="pw-donut-wrap">
              <div
                class="pw-donut"
                [style.--present-end]="donutStops().presentEnd"
                [style.--absent-end]="donutStops().absentEnd"
              >
                <div class="pw-donut-hole">
                  <strong>{{ attendanceRate() }}%</strong>
                  Attendance Rate
                </div>
              </div>
              <div class="pw-legend">
                <span><i style="background:#2f6b3c"></i>Present {{ periodPct('check_in') }}%</span>
                <span><i style="background:#c2410c"></i>Absent {{ periodPct('absent') }}%</span>
                <span><i style="background:#ca8a04"></i>Late {{ periodPct('late') }}%</span>
              </div>
            </div>
            <div class="pw-trend">
              <header class="pw-panel-head">
                <h2>Recent school days</h2>
                @if (trendDelta() !== null) {
                  <p>{{ trendDelta()! >= 0 ? '+' : '' }}{{ trendDelta() }} pp vs previous day</p>
                }
              </header>
              <svg viewBox="0 0 320 160" role="img" aria-label="Attendance trend">
                <polyline
                  fill="none"
                  stroke="#2f6b3c"
                  stroke-width="3"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  [attr.points]="trendPoints()"
                />
                @for (pt of trendDots(); track pt.x) {
                  <circle [attr.cx]="pt.x" [attr.cy]="pt.y" r="4" fill="#2f6b3c" />
                }
              </svg>
            </div>
          </div>
        } @else {
          <p class="pw-hint">No attendance events in this period yet. Record an event to populate insights.</p>
        }
      </section>

      <section class="pw-group pw-glass pw-att-record">
        <header class="pw-group-head">
          <h2>Record attendance</h2>
          @if (auth.hasPermission('attendance.students.record')) {
            <button type="button" class="pw-button pw-button-primary" (click)="openModal('attendance')">
              Record event
            </button>
          }
        </header>
        <ul class="pw-list">
          @for (event of attendance(); track event.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ event.eventType }}</strong>
                <span>{{ event.occurredAt }} · geofence {{ event.withinGeofence ?? 'n/a' }}</span>
              </div>
            </li>
          }
        </ul>
      </section>

      @if (auth.hasPermission('attendance.zones.configure')) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>Geofence zones</h2>
            <button type="button" class="pw-button pw-button-primary" (click)="openModal('geofence')">+ Add zone</button>
          </header>
          <ul class="pw-list">
            @for (zone of geofences(); track zone.id) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>{{ zone.name }}</strong>
                  <span>{{ zone.radiusMeters }} m</span>
                </div>
              </li>
            }
          </ul>
        </section>
      }
    }

    @if (opsTab() === 'finance' && institution.financeOps()) {
      <section class="pw-kpi-grid" aria-label="Finance summary">
        @if (canViewExpenses()) {
          <article class="pw-kpi" data-tone="gold">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="card" /></span>
            <div class="pw-kpi-copy">
              <span>Expense Claims</span>
              <strong>{{ expenses().length }}</strong>
              <em>{{ pendingExpenseCount() }} awaiting approval</em>
            </div>
          </article>
        }
        @if (canViewJournals()) {
          <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="book" /></span>
            <div class="pw-kpi-copy">
              <span>Journal Entries</span>
              <strong>{{ journals().length }}</strong>
              <em>Dr {{ formatMoney(journalDebitTotal()) }}</em>
            </div>
          </article>
        }
        @if (canViewPayroll()) {
          <article class="pw-kpi" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="people" /></span>
            <div class="pw-kpi-copy">
              <span>Payroll Runs</span>
              <strong>{{ payroll().length }}</strong>
              <em>{{ draftPayrollCount() }} in draft</em>
            </div>
          </article>
        }
      </section>

      <div class="pw-filters">
        <label class="pw-search pw-toolbar-grow">
          <pw-icon name="search" />
          <input
            type="search"
            [value]="financeQuery()"
            (input)="financeQuery.set($any($event.target).value || '')"
            placeholder="Search expenses, ledger entries, and payroll..."
            aria-label="Search finance records"
          />
        </label>
        @if (canViewExpenses()) {
          <select class="pw-filter" [value]="expenseStatus()" (change)="expenseStatus.set($any($event.target).value)">
            <option value="all">All Expense Status</option>
            @for (status of expenseStatusOptions(); track status) {
              <option [value]="status">{{ status }}</option>
            }
          </select>
        }
        @if (canViewPayroll()) {
          <select class="pw-filter" [value]="payrollStatus()" (change)="payrollStatus.set($any($event.target).value)">
            <option value="all">All Payroll Status</option>
            @for (status of payrollStatusOptions(); track status) {
              <option [value]="status">{{ status }}</option>
            }
          </select>
        }
      </div>

      @if (canViewExpenses()) {
        <section class="pw-table-section">
          <header class="pw-table-section-head">
            <div>
              <h2>Expenses</h2>
              <p>{{ filteredExpenses().length }} of {{ expenses().length }} claims</p>
            </div>
            @if (auth.hasPermission('expenses.claims.manage')) {
              <div class="pw-cell-actions">
                <button type="button" class="pw-button pw-button-primary" (click)="openModal('expense')">Submit expense</button>
              </div>
            }
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Description</th><th>Amount</th><th>Status</th><th></th></tr></thead>
              <tbody>
                @for (claim of filteredExpenses(); track claim.id) {
                  <tr>
                    <td>{{ claim.description }}</td>
                    <td>{{ formatMoney(claim.amountMinor) }}</td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="claim.status === 'approved' ? 'positive' : claim.status === 'submitted' ? 'warning' : null">
                        {{ claim.status }}
                      </span>
                    </td>
                    <td>
                      @if (claim.status === 'submitted' && auth.hasPermission('expenses.claims.approve')) {
                        <div class="pw-cell-actions">
                          <button type="button" class="pw-button pw-button-secondary" (click)="approveExpense(claim.id)">
                            Approve
                          </button>
                        </div>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No expense claims match these filters.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (canViewJournals()) {
        <section class="pw-table-section">
          <header class="pw-table-section-head">
            <div>
              <h2>Ledger</h2>
              <p>{{ filteredJournals().length }} of {{ journals().length }} entries</p>
            </div>
            @if (auth.hasPermission('accounting.journals.manage')) {
              <div class="pw-cell-actions">
                <button type="button" class="pw-button pw-button-primary" (click)="openModal('journal')">Post journal</button>
              </div>
            }
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Entry</th><th>Memo</th><th>Debit</th><th>Credit</th><th>Posted</th></tr></thead>
              <tbody>
                @for (entry of filteredJournals(); track entry.id) {
                  <tr>
                    <td>{{ entry.entryNumber }}</td>
                    <td>{{ entry.memo || '—' }}</td>
                    <td>{{ formatMoney(entry.debitMinor) }}</td>
                    <td>{{ formatMoney(entry.creditMinor) }}</td>
                    <td>{{ entry.postedOn }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="pw-table-empty">No journal entries match these filters.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (financePanel() === 'bankImport' && auth.hasPermission('accounting.bank_recon.manage')) {
        <section class="pw-form-panel" aria-label="Bank statement import">
          <div class="pw-form-panel-head">
            <div>
              <h2>Import bank statement</h2>
              <p>Line amounts must sum to closing minus opening balance (minor units).</p>
            </div>
            <button type="button" class="pw-button pw-button-secondary" (click)="closeFinancePanel()">Close</button>
          </div>
          <form class="pw-form" [formGroup]="bankStatementForm" (ngSubmit)="createBankStatement()">
            <div class="pw-form-grid">
              <label class="pw-field"><span>Reference</span><input formControlName="reference" /></label>
              <label class="pw-field"><span>Statement date</span><input type="date" formControlName="statementDate" /></label>
              <label class="pw-field"><span>Account code</span><input formControlName="accountCode" /></label>
              <label class="pw-field"><span>Opening (minor)</span><input type="number" formControlName="openingBalanceMinor" /></label>
              <label class="pw-field"><span>Closing (minor)</span><input type="number" formControlName="closingBalanceMinor" /></label>
            </div>
            <div class="pw-table-wrap">
              <table class="pw-table">
                <thead><tr><th>Date</th><th>Description</th><th>Amount (minor)</th><th>External ref</th><th></th></tr></thead>
                <tbody>
                  @for (line of bankLineDrafts(); track $index) {
                    <tr>
                      <td><input type="date" [value]="line.lineDate" (input)="updateBankLine($index, 'lineDate', $any($event.target).value)" /></td>
                      <td><input [value]="line.description" (input)="updateBankLine($index, 'description', $any($event.target).value)" /></td>
                      <td><input type="number" [value]="line.amountMinor" (input)="updateBankLine($index, 'amountMinor', +$any($event.target).value)" /></td>
                      <td><input [value]="line.externalRef" (input)="updateBankLine($index, 'externalRef', $any($event.target).value)" /></td>
                      <td>
                        @if (bankLineDrafts().length > 1) {
                          <button type="button" class="pw-button pw-button-secondary" (click)="removeBankLine($index)">Remove</button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="pw-form-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="addBankLine()">Add line</button>
              <button type="button" class="pw-button pw-button-secondary" (click)="closeFinancePanel()">Cancel</button>
              <button class="pw-button pw-button-primary" type="submit" [disabled]="bankStatementForm.invalid || busy()">Save statement</button>
            </div>
          </form>
        </section>
      }

      @if (financePanel() === 'bankReconcile' && bankStatementDetail(); as detail) {
        <section class="pw-form-panel" aria-label="Bank reconciliation">
          <div class="pw-form-panel-head">
            <div>
              <h2>{{ detail.reference }}</h2>
              <p>{{ detail.statementDate }} · {{ detail.status }} · {{ bankMatchedLineCount(detail) }}/{{ detail.lines.length }} matched</p>
            </div>
            <button type="button" class="pw-button pw-button-secondary" (click)="closeFinancePanel()">Close</button>
          </div>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Date</th><th>Description</th><th>Amount</th><th>Match journal</th><th></th></tr></thead>
              <tbody>
                @for (line of detail.lines; track line.id) {
                  <tr>
                    <td>{{ line.lineDate }}</td>
                    <td>{{ line.description }}</td>
                    <td>{{ formatMoney(line.amountMinor) }}</td>
                    <td>
                      @if (line.matchedJournalEntryId) {
                        <span class="pw-pill" data-tone="positive">Matched</span>
                      } @else if (auth.hasPermission('accounting.bank_recon.manage') && detail.status === 'open') {
                        <select class="pw-filter" [value]="matchJournalByLine()[line.id] || ''" (change)="setMatchJournal(line.id, $any($event.target).value)">
                          <option value="">Select journal</option>
                          @for (entry of journals(); track entry.id) {
                            <option [value]="entry.id">{{ entry.entryNumber }} — {{ entry.memo || 'Ledger entry' }}</option>
                          }
                        </select>
                      } @else {
                        <span>—</span>
                      }
                    </td>
                    <td>
                      @if (!line.matchedJournalEntryId && auth.hasPermission('accounting.bank_recon.manage') && detail.status === 'open') {
                        <button type="button" class="pw-button pw-button-secondary" (click)="matchBankLine(line.id)" [disabled]="!matchJournalByLine()[line.id] || busy()">
                          Match
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (auth.hasPermission('accounting.bank_recon.manage') && detail.status === 'open' && bankMatchedLineCount(detail) === detail.lines.length && detail.lines.length > 0) {
            <div class="pw-form-actions">
              <button type="button" class="pw-button pw-button-primary" (click)="completeBankStatement(detail.id)" [disabled]="busy()">
                Complete reconciliation
              </button>
            </div>
          }
        </section>
      }

      @if (canViewBankRecon()) {
        <section class="pw-table-section">
          <header class="pw-table-section-head">
            <div>
              <h2>Bank reconciliation</h2>
              <p>{{ bankStatements().length }} statements on file</p>
            </div>
            @if (auth.hasPermission('accounting.bank_recon.manage')) {
              <div class="pw-cell-actions">
                <button type="button" class="pw-button pw-button-primary" (click)="openBankImport()">Import statement</button>
              </div>
            }
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Reference</th><th>Date</th><th>Status</th><th>Matched</th><th></th></tr></thead>
              <tbody>
                @for (row of bankStatements(); track row.id) {
                  <tr>
                    <td>{{ row.reference }}</td>
                    <td>{{ row.statementDate }}</td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="row.status === 'reconciled' ? 'positive' : row.status === 'open' ? 'warning' : null">
                        {{ row.status }}
                      </span>
                    </td>
                    <td>{{ row.matchedCount }}/{{ row.lineCount }}</td>
                    <td>
                      <button type="button" class="pw-button pw-button-secondary" (click)="openBankReconcile(row.id)">
                        {{ row.status === 'open' ? 'Reconcile' : 'View' }}
                      </button>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="pw-table-empty">No bank statements yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (financePanel() === 'payslips' && payslips().length) {
        <section class="pw-form-panel" aria-label="Payslips">
          <div class="pw-form-panel-head">
            <div>
              <h2>Payslips</h2>
              <p>Download PDF payslips for this payroll run.</p>
            </div>
            <button type="button" class="pw-button pw-button-secondary" (click)="closeFinancePanel()">Close</button>
          </div>
          <ul class="pw-list">
            @for (slip of payslips(); track slip.id) {
              <li>
                <span>{{ slip.staffName }} — net {{ formatMoney(slip.netMinor) }}</span>
                <button type="button" class="pw-button pw-button-secondary" (click)="downloadPayslip(slip.runId, slip.id)">
                  Download PDF
                </button>
              </li>
            }
          </ul>
        </section>
      }

      @if (canViewPayroll()) {
        <section class="pw-table-section">
          <header class="pw-table-section-head">
            <div>
              <h2>Payroll</h2>
              <p>{{ filteredPayroll().length }} of {{ payroll().length }} runs</p>
            </div>
            @if (auth.hasPermission('payroll.runs.manage')) {
              <div class="pw-cell-actions">
                <button type="button" class="pw-button pw-button-primary" (click)="openModal('payroll')">Create payroll</button>
              </div>
            }
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Period</th><th>Net total</th><th>Status</th><th></th></tr></thead>
              <tbody>
                @for (run of filteredPayroll(); track run.id) {
                  <tr>
                    <td>{{ run.periodLabel }}</td>
                    <td>{{ formatMoney(run.totalNetMinor) }}</td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="run.status === 'paid' ? 'positive' : run.status === 'draft' ? 'warning' : null">
                        {{ run.status }}
                      </span>
                    </td>
                    <td>
                      <div class="pw-cell-actions">
                        @if (run.status === 'draft' && auth.hasPermission('payroll.runs.approve')) {
                          <button type="button" class="pw-button pw-button-secondary" (click)="approvePayroll(run.id)">
                            Approve
                          </button>
                        }
                        @if (run.status === 'approved' && auth.hasPermission('payroll.payouts.execute')) {
                          <button type="button" class="pw-button pw-button-secondary" (click)="executePayout(run.id)">
                            Pay out
                          </button>
                        }
                        @if (auth.hasPermission('payroll.payslips.view')) {
                          <button type="button" class="pw-button pw-button-secondary" (click)="openPayslips(run.id)">
                            Payslips
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No payroll runs match these filters.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    }

    @if (opsTab() === 'inventory' && (auth.hasPermission('ops.inventory.view') || auth.hasPermission('ops.inventory.manage'))) {
      <section class="pw-kpi-grid" aria-label="Inventory summary">
        <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="building" /></span>
            <div class="pw-kpi-copy">
              <span>Items</span>
              <strong>{{ inventory().length }}</strong>
              <em>Tracked SKUs</em>
            </div>
          </article>
        <article class="pw-kpi" data-tone="mint">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
            <div class="pw-kpi-copy">
              <span>Units On Hand</span>
              <strong>{{ totalUnits() }}</strong>
              <em>Across all items</em>
            </div>
          </article>
        <article class="pw-kpi" data-tone="gold">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="bell" /></span>
            <div class="pw-kpi-copy">
              <span>Out Of Stock</span>
              <strong>{{ outOfStockCount() }}</strong>
              <em>Needs restocking</em>
            </div>
          </article>
      </section>

      <div class="pw-filters">
        <label class="pw-search pw-toolbar-grow">
          <pw-icon name="search" />
          <input
            type="search"
            [value]="inventoryQuery()"
            (input)="inventoryQuery.set($any($event.target).value || '')"
            placeholder="Search inventory by SKU or name..."
            aria-label="Search inventory"
          />
        </label>
        <select class="pw-filter" [value]="stockFilter()" (change)="stockFilter.set($any($event.target).value)">
          <option value="all">All Stock Levels</option>
          <option value="in_stock">In stock</option>
          <option value="out_of_stock">Out of stock</option>
        </select>
      </div>

      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Inventory</h2>
            <p>{{ filteredInventory().length }} of {{ inventory().length }} items</p>
          </div>
          @if (auth.hasPermission('ops.inventory.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="openModal('movement')">Record movement</button>
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('inventory')">Upsert item</button>
            </div>
          }
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>SKU</th><th>Item</th><th>On hand</th><th>Stock</th></tr></thead>
            <tbody>
              @for (item of filteredInventory(); track item.id) {
                <tr>
                  <td>{{ item.sku }}</td>
                  <td>{{ item.name }}</td>
                  <td>{{ item.quantityOnHand }}</td>
                  <td>
                    <span class="pw-pill" [attr.data-tone]="item.quantityOnHand > 0 ? 'positive' : 'warning'">
                      {{ item.quantityOnHand > 0 ? 'In stock' : 'Out of stock' }}
                    </span>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="pw-table-empty">No inventory items match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (opsTab() === 'transport' && (auth.hasPermission('ops.transport.view') || auth.hasPermission('ops.transport.manage'))) {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Vehicles</h2>
            <p>{{ transportVehicles().length }} registered</p>
          </div>
          @if (auth.hasPermission('ops.transport.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('vehicle')">Add Vehicle</button>
            </div>
          }
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Plate</th><th>Label</th><th>Capacity</th><th>Status</th></tr></thead>
            <tbody>
              @for (vehicle of transportVehicles(); track vehicle.id) {
                <tr>
                  <td>{{ vehicle.plateNumber }}</td>
                  <td>{{ vehicle.label }}</td>
                  <td>{{ vehicle.capacity }}</td>
                  <td>
                    <span class="pw-pill" [attr.data-tone]="vehicle.active ? 'positive' : 'warning'">
                      {{ vehicle.active ? 'Active' : 'Inactive' }}
                    </span>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="pw-table-empty">No vehicles yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Routes</h2>
            <p>{{ transportRoutes().length }} routes</p>
          </div>
          @if (auth.hasPermission('ops.transport.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="openModal('transportAssign')">
                Assign Student
              </button>
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('route')">Add Route</button>
            </div>
          }
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Code</th><th>Name</th><th>Vehicle</th><th>Departure</th><th>Assigned</th></tr></thead>
            <tbody>
              @for (route of transportRoutes(); track route.id) {
                <tr>
                  <td>{{ route.code }}</td>
                  <td>{{ route.name }}</td>
                  <td>{{ route.vehicleLabel || '—' }}</td>
                  <td>{{ route.departureTime || '—' }}</td>
                  <td>{{ route.assignedCount }}</td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="pw-table-empty">No routes yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Student assignments</h2>
            <p>{{ transportAssignments().length }} active</p>
          </div>
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Route</th>
                <th>Vehicle</th>
                <th>Departure</th>
                <th>Pickup</th>
              </tr>
            </thead>
            <tbody>
              @for (row of transportAssignments(); track row.id) {
                <tr>
                  <td>{{ row.admissionNumber }} · {{ row.studentName }}</td>
                  <td>{{ row.routeCode }} · {{ row.routeName }}</td>
                  <td>
                    @if (row.vehicleLabel || row.vehiclePlate) {
                      {{ row.vehicleLabel || 'Bus' }}
                      @if (row.vehiclePlate) {
                        · {{ row.vehiclePlate }}
                      }
                    } @else {
                      —
                    }
                  </td>
                  <td>{{ row.departureTime || '—' }}</td>
                  <td>{{ row.pickupPoint || '—' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="pw-table-empty">No students assigned to routes yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    <pw-modal
      [open]="modal() === 'attendance'"
      title="Record student attendance"
      subtitle="Staff must sign themselves on Attendance with live GPS."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="attendanceForm" (ngSubmit)="recordAttendance()">
        <div class="pw-modal-content">
          <div class="pw-form-grid">
            <label class="pw-field pw-span-2">
              <span>Student</span>
              <select formControlName="subjectId">
                <option value="">Select student</option>
                @for (student of students(); track student.id) {
                  <option [value]="student.id">
                    {{ student.admissionNumber }} · {{ student.firstName }} {{ student.lastName }}
                  </option>
                }
              </select>
            </label>
            <label class="pw-field pw-span-2">
              <span>Event</span>
              <select formControlName="eventType">
                <option value="check_in">Check in</option>
                <option value="check_out">Check out</option>
                <option value="late">Late</option>
                <option value="absent">Absent</option>
              </select>
            </label>
          </div>
          <p class="pw-hint">
            Need to sign yourself in?
            <a routerLink="/attendance">Open Attendance</a>
          </p>
        </div>
        <div class="pw-modal-footer">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="attendanceForm.invalid || busy()">
            Record event
          </button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'geofence'"
      title="Add geofence zone"
      subtitle="Approved campus boundary for attendance."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="geofenceForm" (ngSubmit)="createGeofence()">
        <div class="pw-inset">
          <label class="pw-field"><span>Name</span><input formControlName="name" /></label>
          <label class="pw-field"><span>Latitude</span><input type="number" step="any" formControlName="latitude" /></label>
          <label class="pw-field"><span>Longitude</span><input type="number" step="any" formControlName="longitude" /></label>
          <label class="pw-field"><span>Radius (m)</span><input type="number" formControlName="radiusMeters" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="geofenceForm.invalid || busy()">Add zone</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'expense'"
      title="Submit Expense"
      subtitle="Expense Claim For Approval."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="expenseForm" (ngSubmit)="createExpense()">
        <div class="pw-inset">
          <label class="pw-field"><span>Description</span><input formControlName="description" /></label>
          <label class="pw-field"><span>Amount (minor)</span><input type="number" formControlName="amountMinor" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="expenseForm.invalid || busy()">Submit claim</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'journal'"
      title="Post journal"
      subtitle="Double-entry ledger posting."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="journalForm" (ngSubmit)="createJournal()">
        <div class="pw-inset">
          <label class="pw-field"><span>Memo</span><input formControlName="memo" /></label>
          <label class="pw-field">
            <span>Debit account</span>
            <select formControlName="debitAccount">
              @for (acct of ledgerAccounts; track acct.code) {
                <option [value]="acct.code">{{ acct.label }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Credit account</span>
            <select formControlName="creditAccount">
              @for (acct of ledgerAccounts; track acct.code) {
                <option [value]="acct.code">{{ acct.label }}</option>
              }
            </select>
          </label>
          <label class="pw-field"><span>Amount (minor)</span><input type="number" formControlName="amountMinor" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="journalForm.invalid || busy()">Post journal</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'payroll'"
      title="Create payroll"
      subtitle="Draft payroll run for one staff member."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="payrollForm" (ngSubmit)="createPayroll()">
        <div class="pw-inset">
          <label class="pw-field"><span>Period</span><input formControlName="periodLabel" /></label>
          <label class="pw-field">
            <span>Staff</span>
            <select formControlName="staffUserId">
              <option value="">Select staff</option>
              @for (member of staff(); track member.id) {
                <option [value]="member.id">{{ member.displayName }}</option>
              }
            </select>
          </label>
          <label class="pw-field"><span>Gross (minor)</span><input type="number" formControlName="grossMinor" /></label>
          <label class="pw-field"><span>Net (minor, optional)</span><input type="number" formControlName="netMinor" placeholder="Tax applied from settings" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="payrollForm.invalid || busy()">Create draft run</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'inventory'"
      title="Upsert inventory"
      subtitle="Name and quantity on hand (SKU is generated)."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="inventoryForm" (ngSubmit)="upsertInventory()">
        <div class="pw-inset">
          <label class="pw-field"><span>Name</span><input formControlName="name" /></label>
          <label class="pw-field"><span>Qty</span><input type="number" formControlName="quantityOnHand" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="inventoryForm.invalid || busy()">Upsert item</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'movement'"
      title="Record movement"
      subtitle="Stock in, out, or adjustment."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="movementForm" (ngSubmit)="recordMovement()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Item</span>
            <select formControlName="itemId">
              <option value="">Select item</option>
              @for (item of inventory(); track item.id) {
                <option [value]="item.id">{{ item.sku }} · {{ item.name }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Movement</span>
            <select formControlName="movementType">
              <option value="in">In</option>
              <option value="out">Out</option>
              <option value="adjust">Adjust</option>
            </select>
          </label>
          <label class="pw-field"><span>Quantity</span><input type="number" formControlName="quantity" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="movementForm.invalid || busy()">Record movement</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'vehicle'"
      title="Add vehicle"
      subtitle="Register a bus or van for campus routes."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="vehicleForm" (ngSubmit)="upsertVehicle()">
        <div class="pw-inset">
          <label class="pw-field"><span>Plate</span><input formControlName="plateNumber" /></label>
          <label class="pw-field"><span>Label</span><input formControlName="label" /></label>
          <label class="pw-field"><span>Capacity</span><input type="number" formControlName="capacity" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="vehicleForm.invalid || busy()">
            Save Vehicle
          </button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'route'"
      title="Add route"
      subtitle="Link a pickup corridor to a vehicle."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="routeForm" (ngSubmit)="upsertRoute()">
        <div class="pw-inset">
          <label class="pw-field"><span>Name</span><input formControlName="name" (input)="onRouteNameInput()" /></label>
          <label class="pw-field"><span>Code</span><input formControlName="code" /></label>
          <label class="pw-field">
            <span>Vehicle</span>
            <select formControlName="vehicleId">
              <option value="">Unassigned</option>
              @for (vehicle of transportVehicles(); track vehicle.id) {
                <option [value]="vehicle.id">{{ vehicle.plateNumber }} · {{ vehicle.label }}</option>
              }
            </select>
          </label>
          <label class="pw-field"><span>Departure</span><input formControlName="departureTime" placeholder="07:30" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="routeForm.invalid || busy()">
            Save Route
          </button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'transportAssign'"
      title="Assign student"
      subtitle="Place a student on an active route."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="transportAssignForm" (ngSubmit)="assignTransportStudent()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Route</span>
            <select formControlName="routeId">
              <option value="">Select route</option>
              @for (route of transportRoutes(); track route.id) {
                <option [value]="route.id">{{ route.code }} · {{ route.name }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Student</span>
            <select formControlName="studentId">
              <option value="">Select student</option>
              @for (student of students(); track student.id) {
                <option [value]="student.id">
                  {{ student.admissionNumber }} · {{ student.firstName }} {{ student.lastName }}
                </option>
              }
            </select>
          </label>
          <label class="pw-field"><span>Pickup point</span><input formControlName="pickupPoint" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button
            class="pw-button pw-button-primary"
            type="submit"
            [disabled]="transportAssignForm.invalid || busy()"
          >
            Assign
          </button>
        </div>
      </form>
    </pw-modal>
  `,
})
export class OperationsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly paystackCheckout = inject(PaystackCheckoutService);
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthService);
  readonly institution = inject(InstitutionProfileService);
  readonly branches = inject(BranchContextService);
  readonly ledgerAccounts = LEDGER_ACCOUNTS;

  readonly opsTab = signal<'attendance' | 'finance' | 'inventory' | 'transport'>('attendance');
  readonly attPeriod = signal<'today' | 'week' | 'month'>('today');
  readonly attendance = signal<AttendanceEvent[]>([]);
  readonly geofences = signal<GeofenceZone[]>([]);
  readonly invoices = signal<FeeInvoice[]>([]);
  readonly structures = signal<FeeStructure[]>([]);
  readonly expenses = signal<ExpenseClaim[]>([]);
  readonly journals = signal<JournalEntry[]>([]);
  readonly payroll = signal<PayrollRun[]>([]);
  readonly inventory = signal<InventoryItem[]>([]);
  readonly transportVehicles = signal<TransportVehicle[]>([]);
  readonly transportRoutes = signal<TransportRoute[]>([]);
  readonly transportAssignments = signal<TransportAssignment[]>([]);
  readonly students = signal<StudentOption[]>([]);
  readonly staff = signal<StaffOption[]>([]);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly modal = signal<OperationsModal>(null);
  readonly feeQuery = signal('');
  readonly invoiceStatus = signal('all');
  readonly frequencyFilter = signal('all');
  readonly financeQuery = signal('');
  readonly expenseStatus = signal('all');
  readonly payrollStatus = signal('all');
  readonly financePanel = signal<'bankImport' | 'bankReconcile' | 'payslips' | null>(null);
  readonly bankStatements = signal<BankStatementRow[]>([]);
  readonly bankStatementDetail = signal<BankStatementDetail | null>(null);
  readonly bankLineDrafts = signal([
    { lineDate: new Date().toISOString().slice(0, 10), description: '', amountMinor: 0, externalRef: '' },
  ]);
  readonly matchJournalByLine = signal<Record<string, string>>({});
  readonly payslips = signal<PayslipRow[]>([]);
  readonly inventoryQuery = signal('');
  readonly stockFilter = signal('all');

  readonly canViewInvoices = computed(
    () => this.auth.hasPermission('fees.invoices.view') || this.auth.hasPermission('fees.invoices.manage'),
  );
  readonly canViewStructures = computed(
    () => this.auth.hasPermission('fees.structures.view') || this.auth.hasPermission('fees.structures.manage'),
  );
  readonly canViewExpenses = computed(
    () => this.auth.hasPermission('expenses.claims.view') || this.auth.hasPermission('expenses.claims.manage'),
  );
  readonly canViewJournals = computed(
    () => this.auth.hasPermission('accounting.journals.view') || this.auth.hasPermission('accounting.journals.manage'),
  );
  readonly canViewPayroll = computed(
    () => this.auth.hasPermission('payroll.runs.view') || this.auth.hasPermission('payroll.runs.manage'),
  );
  readonly canViewBankRecon = computed(
    () =>
      this.auth.hasPermission('accounting.bank_recon.view') ||
      this.auth.hasPermission('accounting.bank_recon.manage'),
  );

  readonly invoiceStatusOptions = computed(() =>
    Array.from(new Set(this.invoices().map((row) => row.status))).sort(),
  );
  readonly frequencyOptions = computed(() =>
    Array.from(new Set(this.structures().map((row) => row.frequency))).sort(),
  );
  readonly expenseStatusOptions = computed(() =>
    Array.from(new Set(this.expenses().map((row) => row.status))).sort(),
  );
  readonly payrollStatusOptions = computed(() =>
    Array.from(new Set(this.payroll().map((row) => row.status))).sort(),
  );

  readonly filteredInvoices = computed(() => {
    const q = this.feeQuery().trim().toLowerCase();
    const status = this.invoiceStatus();
    return this.invoices().filter(
      (row) =>
        (status === 'all' || row.status === status) &&
        (!q || `${row.invoiceNumber} ${row.description}`.toLowerCase().includes(q)),
    );
  });

  readonly filteredStructures = computed(() => {
    const q = this.feeQuery().trim().toLowerCase();
    const frequency = this.frequencyFilter();
    return this.structures().filter(
      (row) =>
        (frequency === 'all' || row.frequency === frequency) &&
        (!q || `${row.code} ${row.name}`.toLowerCase().includes(q)),
    );
  });

  readonly filteredExpenses = computed(() => {
    const q = this.financeQuery().trim().toLowerCase();
    const status = this.expenseStatus();
    return this.expenses().filter(
      (row) =>
        (status === 'all' || row.status === status) && (!q || row.description.toLowerCase().includes(q)),
    );
  });

  readonly filteredJournals = computed(() => {
    const q = this.financeQuery().trim().toLowerCase();
    return this.journals().filter(
      (row) => !q || `${row.entryNumber} ${row.memo || ''}`.toLowerCase().includes(q),
    );
  });

  readonly filteredPayroll = computed(() => {
    const q = this.financeQuery().trim().toLowerCase();
    const status = this.payrollStatus();
    return this.payroll().filter(
      (row) =>
        (status === 'all' || row.status === status) && (!q || row.periodLabel.toLowerCase().includes(q)),
    );
  });

  readonly filteredInventory = computed(() => {
    const q = this.inventoryQuery().trim().toLowerCase();
    const stock = this.stockFilter();
    return this.inventory().filter((row) => {
      if (stock === 'in_stock' && row.quantityOnHand <= 0) {
        return false;
      }
      if (stock === 'out_of_stock' && row.quantityOnHand > 0) {
        return false;
      }
      return !q || `${row.sku} ${row.name}`.toLowerCase().includes(q);
    });
  });

  readonly openInvoiceCount = computed(
    () => this.invoices().filter((row) => row.status !== 'paid' && row.status !== 'void').length,
  );
  readonly pendingExpenseCount = computed(
    () => this.expenses().filter((row) => row.status === 'submitted').length,
  );
  readonly draftPayrollCount = computed(
    () => this.payroll().filter((row) => row.status === 'draft').length,
  );
  readonly journalDebitTotal = computed(() =>
    this.journals().reduce((sum, row) => sum + row.debitMinor, 0),
  );
  readonly totalUnits = computed(() =>
    this.inventory().reduce((sum, row) => sum + row.quantityOnHand, 0),
  );
  readonly outOfStockCount = computed(
    () => this.inventory().filter((row) => row.quantityOnHand <= 0).length,
  );

  invoiceTotal(scope: 'all' | 'paid') {
    return this.invoices()
      .filter((row) => scope === 'all' || row.status === 'paid')
      .reduce((sum, row) => sum + row.amountMinor, 0);
  }

  formatMoney(amountMinor: number) {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      maximumFractionDigits: 2,
    }).format((amountMinor || 0) / 100);
  }
  opsCrumbs() {
    const tab = this.opsTab();
    const tabLabel =
      tab === 'attendance' ? 'Attendance' : tab === 'finance' ? 'Finance' : 'Inventory';
    return [
      { label: 'Home', link: '/' as const },
      { label: 'Operations' },
      { label: tabLabel },
    ];
  }

  opsTitle() {
    const tab = this.opsTab();
    if (tab === 'attendance') {
      return 'Attendance (Geofenced)';
    }
    if (tab === 'finance') {
      return 'Finance';
    }
    return 'Inventory';
  }

  opsSubtitle() {
    const tab = this.opsTab();
    if (tab === 'attendance') {
      return 'Real-Time Attendance Within An Approved School Location.';
    }
    if (tab === 'finance') {
      return 'Expenses, Ledger Journals, And Payroll For The Working Campus.';
    }
    return 'Stock Items And Movements For The Working Campus.';
  }

  readonly todayLabel = new Intl.DateTimeFormat('en', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  readonly periodEvents = computed(() => {
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    if (this.attPeriod() === 'week') {
      start.setDate(start.getDate() - 6);
    } else if (this.attPeriod() === 'month') {
      start.setDate(1);
    }
    return this.attendance().filter((event) => {
      const at = new Date(event.occurredAt);
      return !Number.isNaN(at.getTime()) && at >= start;
    });
  });

  attendanceCount(type: string) {
    return this.attendance().filter((event) => event.eventType === type).length;
  }

  attendancePct(type: string) {
    const total = this.attendance().length;
    if (!total) {
      return 0;
    }
    return Math.round((this.attendanceCount(type) / total) * 1000) / 10;
  }

  periodCount(type: string) {
    return this.periodEvents().filter((event) => event.eventType === type).length;
  }

  periodPct(type: string) {
    const total = this.periodEvents().length;
    if (!total) {
      return 0;
    }
    return Math.round((this.periodCount(type) / total) * 1000) / 10;
  }

  attendanceRate() {
    const total = this.periodEvents().length;
    if (!total) {
      return 0;
    }
    return Math.round((this.periodCount('check_in') / total) * 1000) / 10;
  }

  donutStops() {
    const present = this.periodPct('check_in');
    const absent = this.periodPct('absent');
    return {
      presentEnd: `${present}%`,
      absentEnd: `${present + absent}%`,
    };
  }

  private dailyRates(): Array<{ day: string; rate: number }> {
    const map = new Map<string, { present: number; total: number }>();
    for (const event of this.attendance()) {
      const at = new Date(event.occurredAt);
      if (Number.isNaN(at.getTime())) {
        continue;
      }
      const key = at.toISOString().slice(0, 10);
      const row = map.get(key) ?? { present: 0, total: 0 };
      row.total += 1;
      if (event.eventType === 'check_in') {
        row.present += 1;
      }
      map.set(key, row);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-5)
      .map(([day, row]) => ({
        day,
        rate: row.total ? (row.present / row.total) * 100 : 0,
      }));
  }

  trendPoints() {
    const rates = this.dailyRates();
    if (!rates.length) {
      return '';
    }
    const width = 320;
    const height = 160;
    const pad = 16;
    return rates
      .map((row, index) => {
        const x = pad + (index * (width - pad * 2)) / Math.max(rates.length - 1, 1);
        const y = height - pad - (row.rate / 100) * (height - pad * 2);
        return `${x},${y}`;
      })
      .join(' ');
  }

  trendDots() {
    const rates = this.dailyRates();
    if (!rates.length) {
      return [] as Array<{ x: number; y: number }>;
    }
    const width = 320;
    const height = 160;
    const pad = 16;
    return rates.map((row, index) => {
      const x = pad + (index * (width - pad * 2)) / Math.max(rates.length - 1, 1);
      const y = height - pad - (row.rate / 100) * (height - pad * 2);
      return { x, y };
    });
  }

  trendDelta() {
    const rates = this.dailyRates();
    if (rates.length < 2) {
      return null;
    }
    const last = rates[rates.length - 1].rate;
    const prev = rates[rates.length - 2].rate;
    return Math.round((last - prev) * 10) / 10;
  }

  readonly attendanceForm = this.fb.nonNullable.group({
    subjectId: ['', Validators.required],
    eventType: ['check_in', Validators.required],
  });

  readonly geofenceForm = this.fb.nonNullable.group({
    name: ['Campus gate', Validators.required],
    latitude: [12.1704, Validators.required],
    longitude: [6.6641, Validators.required],
    radiusMeters: [180, Validators.required],
  });

  readonly invoiceForm = this.fb.nonNullable.group({
    description: ['Tuition', Validators.required],
    amountMinor: [0, Validators.required],
  });

  readonly structureForm = this.fb.nonNullable.group({
    name: ['Tuition', Validators.required],
    amountMinor: [50000, Validators.required],
    frequency: ['term' as 'once' | 'term' | 'session' | 'month', Validators.required],
  });

  readonly expenseForm = this.fb.nonNullable.group({
    description: ['Supplies', Validators.required],
    amountMinor: [1000, Validators.required],
  });

  readonly journalForm = this.fb.nonNullable.group({
    memo: ['Campus journal'],
    debitAccount: ['1000', Validators.required],
    creditAccount: ['4000', Validators.required],
    amountMinor: [1000, Validators.required],
  });

  readonly payrollForm = this.fb.nonNullable.group({
    periodLabel: ['', Validators.required],
    staffUserId: ['', Validators.required],
    grossMinor: [15000000, Validators.required],
    netMinor: [''],
  });

  readonly bankStatementForm = this.fb.nonNullable.group({
    reference: ['', Validators.required],
    statementDate: [new Date().toISOString().slice(0, 10), Validators.required],
    accountCode: ['1000', Validators.required],
    openingBalanceMinor: [0, Validators.required],
    closingBalanceMinor: [0, Validators.required],
  });

  readonly inventoryForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    quantityOnHand: [0, Validators.required],
  });

  readonly movementForm = this.fb.nonNullable.group({
    itemId: ['', Validators.required],
    movementType: ['in' as 'in' | 'out' | 'adjust', Validators.required],
    quantity: [1, Validators.required],
  });

  readonly vehicleForm = this.fb.nonNullable.group({
    plateNumber: ['', Validators.required],
    label: ['', Validators.required],
    capacity: [30, Validators.required],
  });

  readonly routeForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    code: ['', Validators.required],
    vehicleId: [''],
    departureTime: [''],
  });

  readonly transportAssignForm = this.fb.nonNullable.group({
    routeId: ['', Validators.required],
    studentId: ['', Validators.required],
    pickupPoint: [''],
  });

  constructor() {
    effect(() => {
      const branchId = this.branches.branchId();
      if (branchId) {
        this.reload();
      }
    });
  }

  ngOnInit() {
    void this.branches.ensureLoaded();
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab === 'fees') {
      void this.router.navigate(['/fees']);
      return;
    }
    if (tab === 'attendance') {
      void this.router.navigate(['/attendance']);
      return;
    }
    if (tab === 'finance' || tab === 'inventory' || tab === 'transport') {
      this.opsTab.set(tab);
    } else {
      this.opsTab.set(this.defaultOpsTab());
    }
  }

  private defaultOpsTab(): 'attendance' | 'finance' | 'inventory' | 'transport' {
    if (
      this.auth.hasPermission('expenses.claims.view') ||
      this.auth.hasPermission('accounting.journals.view') ||
      this.auth.hasPermission('payroll.runs.view')
    ) {
      return 'finance';
    }
    if (this.auth.hasPermission('ops.inventory.view')) {
      return 'inventory';
    }
    if (this.auth.hasPermission('ops.transport.view')) {
      return 'transport';
    }
    return 'finance';
  }

  reload() {
    const branchId = this.branches.branchId();
    if (!branchId) {
      return;
    }
    const params = { branchId };
    if (this.auth.hasPermission('attendance.records.view')) {
      this.http
        .get<AttendanceEvent[]>(`${API_BASE}/tenant/attendance/events`, { params })
        .subscribe({ next: (rows) => this.attendance.set(rows) });
      this.http
        .get<GeofenceZone[]>(`${API_BASE}/tenant/attendance/geofences`, { params })
        .subscribe({ next: (rows) => this.geofences.set(rows) });
    }
    if (this.auth.hasPermission('fees.invoices.view')) {
      this.http
        .get<FeeInvoice[]>(`${API_BASE}/tenant/fees/invoices`, { params })
        .subscribe({ next: (rows) => this.invoices.set(rows) });
    }
    if (this.auth.hasPermission('fees.structures.view')) {
      this.http
        .get<FeeStructure[]>(`${API_BASE}/tenant/fees/structures`, { params })
        .subscribe({ next: (rows) => this.structures.set(rows) });
    }
    if (this.auth.hasPermission('expenses.claims.view')) {
      this.http
        .get<ExpenseClaim[]>(`${API_BASE}/tenant/expenses/claims`, { params })
        .subscribe({ next: (rows) => this.expenses.set(rows) });
    }
    if (this.auth.hasPermission('accounting.journals.view')) {
      this.http
        .get<JournalEntry[]>(`${API_BASE}/tenant/accounting/journals`, { params })
        .subscribe({ next: (rows) => this.journals.set(rows) });
    }
    if (this.auth.hasPermission('payroll.runs.view')) {
      this.http
        .get<PayrollRun[]>(`${API_BASE}/tenant/payroll/runs`, { params })
        .subscribe({ next: (rows) => this.payroll.set(rows) });
    }
    if (this.canViewBankRecon()) {
      this.http
        .get<BankStatementRow[]>(`${API_BASE}/tenant/accounting/bank-statements`, { params })
        .subscribe({ next: (rows) => this.bankStatements.set(rows), error: () => this.bankStatements.set([]) });
    }
    if (this.auth.hasPermission('ops.inventory.view')) {
      this.http
        .get<InventoryItem[]>(`${API_BASE}/tenant/ops/inventory/items`, { params })
        .subscribe({ next: (rows) => this.inventory.set(rows) });
    }
    if (this.auth.hasPermission('ops.transport.view') || this.auth.hasPermission('ops.transport.manage')) {
      this.http
        .get<TransportVehicle[]>(`${API_BASE}/tenant/ops/transport/vehicles`, { params })
        .subscribe({
          next: (rows) => this.transportVehicles.set(rows),
          error: () => this.transportVehicles.set([]),
        });
      this.http
        .get<TransportRoute[]>(`${API_BASE}/tenant/ops/transport/routes`, { params })
        .subscribe({
          next: (rows) => this.transportRoutes.set(rows),
          error: () => this.transportRoutes.set([]),
        });
      this.http
        .get<TransportAssignment[]>(`${API_BASE}/tenant/ops/transport/assignments`, { params })
        .subscribe({
          next: (rows) => this.transportAssignments.set(rows),
          error: () => this.transportAssignments.set([]),
        });
    }
    if (
      this.auth.hasPermission('attendance.students.record') ||
      this.auth.hasPermission('fees.invoices.manage') ||
      this.auth.hasPermission('ops.transport.manage')
    ) {
      this.http
        .get<StudentOption[]>(`${API_BASE}/tenant/students`, { params })
        .subscribe({ next: (rows) => this.students.set(rows), error: () => this.students.set([]) });
    }
    if (
      this.auth.hasPermission('attendance.students.record') ||
      this.auth.hasPermission('payroll.runs.manage')
    ) {
      this.http
        .get<StaffOption[]>(`${API_BASE}/tenant/hr/staff`)
        .subscribe({ next: (rows) => this.staff.set(rows), error: () => this.staff.set([]) });
    }
  }

  openModal(kind: Exclude<OperationsModal, null>) {
    this.error.set('');
    this.modal.set(kind);
  }

  closeModal() {
    this.modal.set(null);
  }

  recordAttendance() {
    const branchId = this.branches.branchId();
    if (!branchId || this.attendanceForm.invalid) {
      return;
    }
    const value = this.attendanceForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/attendance/events`, {
        branchId,
        subjectType: 'student',
        subjectId: value.subjectId,
        eventType: value.eventType,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Attendance failed');
          this.busy.set(false);
        },
      });
  }

  createGeofence() {
    const branchId = this.branches.branchId();
    if (!branchId || this.geofenceForm.invalid) {
      return;
    }
    const value = this.geofenceForm.getRawValue();
    this.busy.set(true);
    this.http.post(`${API_BASE}/tenant/attendance/geofences`, { branchId, ...value }).subscribe({
      next: () => {
        this.busy.set(false);
        this.closeModal();
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Geofence failed');
        this.busy.set(false);
      },
    });
  }

  createInvoice() {
    const branchId = this.branches.branchId();
    if (!branchId || this.invoiceForm.invalid) {
      return;
    }
    const value = this.invoiceForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/fees/invoices`, {
        branchId,
        invoiceNumber: autoRef('INV'),
        description: value.description,
        amountMinor: Number(value.amountMinor),
        currency: 'NGN',
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Invoice failed');
          this.busy.set(false);
        },
      });
  }

  createStructure() {
    const branchId = this.branches.branchId();
    if (!branchId || this.structureForm.invalid) {
      return;
    }
    const value = this.structureForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/fees/structures`, {
        branchId,
        code: slugifyCode(value.name, 'fee'),
        name: value.name,
        amountMinor: Number(value.amountMinor),
        currency: 'NGN',
        frequency: value.frequency,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Structure failed');
          this.busy.set(false);
        },
      });
  }

  createExpense() {
    const branchId = this.branches.branchId();
    if (!branchId || this.expenseForm.invalid) {
      return;
    }
    const value = this.expenseForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/expenses/claims`, {
        branchId,
        description: value.description,
        amountMinor: Number(value.amountMinor),
        currency: 'NGN',
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Expense failed');
          this.busy.set(false);
        },
      });
  }

  async approveExpense(claimId: string) {
    const ok = await this.confirm.ask({
      title: 'Approve expense?',
      message: 'Approving posts this claim for reimbursement. The submitter cannot approve their own claim.',
      confirmLabel: 'Approve expense',
    });
    if (!ok) {
      return;
    }
    this.busy.set(true);
    this.http.post(`${API_BASE}/tenant/expenses/claims/${claimId}/approve`, {}).subscribe({
      next: () => {
        this.busy.set(false);
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Expense approval failed');
        this.busy.set(false);
      },
    });
  }

  async approvePayroll(runId: string) {
    const ok = await this.confirm.ask({
      title: 'Approve payroll run?',
      message: 'Approved runs can be paid out. This cannot be undone from the desk.',
      confirmLabel: 'Approve payroll',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    this.busy.set(true);
    this.http.post(`${API_BASE}/tenant/payroll/runs/${runId}/approve`, {}).subscribe({
      next: () => {
        this.busy.set(false);
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Approval failed');
        this.busy.set(false);
      },
    });
  }

  checkoutInvoice(invoice: FeeInvoice) {
    const email = this.auth.user()?.email;
    if (!email) {
      this.error.set('Missing staff email for checkout');
      return;
    }
    this.busy.set(true);
    this.http
      .post<{
        authorizationUrl?: string;
        accessCode?: string;
        reference: string;
        publicKey?: string;
      }>(`${API_BASE}/tenant/payments/fees/checkout`, {
        invoiceId: invoice.id,
        payerEmail: email,
        callbackUrl: window.location.href,
      })
      .subscribe({
        next: (result) => {
          void this.paystackCheckout
            .open({
              accessCode: result.accessCode,
              authorizationUrl: result.authorizationUrl,
              reference: result.reference,
              publicKey: result.publicKey,
            })
            .then((outcome) => {
              if (outcome.status === 'redirected') {
                this.busy.set(false);
                return;
              }
              if (outcome.status === 'success') {
                this.http
                  .post(`${API_BASE}/tenant/payments/fees/verify`, { reference: outcome.reference })
                  .subscribe({
                    next: () => {
                      this.busy.set(false);
                      this.reload();
                    },
                    error: (err) => {
                      this.error.set(err?.error?.message ?? 'Payment completed but verification failed');
                      this.busy.set(false);
                      this.reload();
                    },
                  });
                return;
              }
              this.busy.set(false);
              if (outcome.status === 'cancelled') {
                this.error.set('Checkout was cancelled');
              } else {
                this.error.set(outcome.message || 'Checkout failed');
              }
            });
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Checkout failed');
          this.busy.set(false);
        },
      });
  }

  recordCashPayment(invoice: FeeInvoice) {
    const branchId = this.branches.branchId() || invoice.branchId;
    if (!branchId) {
      return;
    }
    const outstanding =
      invoice.outstandingMinor != null
        ? Math.max(0, Number(invoice.outstandingMinor))
        : Math.max(0, Number(invoice.amountMinor || 0) - Number(invoice.paidMinor || 0));
    if (outstanding <= 0) {
      this.error.set('Invoice has no outstanding balance');
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/fees/payments`, {
        invoiceId: invoice.id,
        branchId,
        amountMinor: outstanding,
        currency: invoice.currency || 'NGN',
        method: 'cash',
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Cash payment failed');
          this.busy.set(false);
        },
      });
  }

  createJournal() {
    const branchId = this.branches.branchId();
    if (!branchId || this.journalForm.invalid) {
      return;
    }
    const value = this.journalForm.getRawValue();
    const amount = Number(value.amountMinor);
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/accounting/journals`, {
        branchId,
        entryNumber: autoRef('JE'),
        memo: value.memo || undefined,
        lines: [
          { accountCode: value.debitAccount, debitMinor: amount, creditMinor: 0 },
          { accountCode: value.creditAccount, debitMinor: 0, creditMinor: amount },
        ],
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.journalForm.patchValue({
            memo: 'Campus journal',
          });
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Journal failed');
          this.busy.set(false);
        },
      });
  }

  bankMatchedLineCount(detail: BankStatementDetail): number {
    return detail.lines.filter((line) => line.matchedJournalEntryId).length;
  }

  closeFinancePanel() {
    this.financePanel.set(null);
    this.bankStatementDetail.set(null);
    this.payslips.set([]);
    this.matchJournalByLine.set({});
  }

  openBankImport() {
    this.error.set('');
    this.financePanel.set('bankImport');
    this.bankLineDrafts.set([
      { lineDate: new Date().toISOString().slice(0, 10), description: '', amountMinor: 0, externalRef: '' },
    ]);
  }

  addBankLine() {
    this.bankLineDrafts.update((rows) => [
      ...rows,
      { lineDate: new Date().toISOString().slice(0, 10), description: '', amountMinor: 0, externalRef: '' },
    ]);
  }

  removeBankLine(index: number) {
    this.bankLineDrafts.update((rows) => rows.filter((_, i) => i !== index));
  }

  updateBankLine(index: number, field: 'lineDate' | 'description' | 'amountMinor' | 'externalRef', value: string | number) {
    this.bankLineDrafts.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  }

  createBankStatement() {
    const branchId = this.branches.branchId();
    if (!branchId || this.bankStatementForm.invalid) {
      return;
    }
    const value = this.bankStatementForm.getRawValue();
    const lines = this.bankLineDrafts().filter((line) => line.description.trim() && line.amountMinor !== 0);
    if (!lines.length) {
      this.error.set('Add at least one statement line with description and non-zero amount');
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/accounting/bank-statements`, {
        branchId,
        reference: value.reference,
        statementDate: value.statementDate,
        accountCode: value.accountCode,
        openingBalanceMinor: Number(value.openingBalanceMinor),
        closingBalanceMinor: Number(value.closingBalanceMinor),
        currency: 'NGN',
        lines: lines.map((line) => ({
          lineDate: line.lineDate,
          description: line.description,
          amountMinor: Number(line.amountMinor),
          externalRef: line.externalRef || undefined,
        })),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeFinancePanel();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Bank statement import failed');
          this.busy.set(false);
        },
      });
  }

  openBankReconcile(statementId: string) {
    this.error.set('');
    this.busy.set(true);
    this.http.get<BankStatementDetail>(`${API_BASE}/tenant/accounting/bank-statements/${statementId}`).subscribe({
      next: (detail) => {
        const matchedCount = detail.lines.filter((line) => line.matchedJournalEntryId).length;
        this.bankStatementDetail.set({
          ...detail,
          lineCount: detail.lines.length,
          matchedCount,
        });
        this.financePanel.set('bankReconcile');
        this.matchJournalByLine.set({});
        this.busy.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Could not load bank statement');
        this.busy.set(false);
      },
    });
  }

  setMatchJournal(lineId: string, journalEntryId: string) {
    this.matchJournalByLine.update((map) => ({ ...map, [lineId]: journalEntryId }));
  }

  matchBankLine(lineId: string) {
    const journalEntryId = this.matchJournalByLine()[lineId];
    if (!journalEntryId) {
      return;
    }
    this.busy.set(true);
    this.http
      .post<BankStatementDetail>(
        `${API_BASE}/tenant/accounting/bank-statements/lines/${lineId}/match`,
        { journalEntryId },
      )
      .subscribe({
        next: (detail) => {
          const matchedCount = detail.lines.filter((line) => line.matchedJournalEntryId).length;
          this.bankStatementDetail.set({
            ...detail,
            lineCount: detail.lines.length,
            matchedCount,
          });
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Match failed');
          this.busy.set(false);
        },
      });
  }

  completeBankStatement(statementId: string) {
    this.busy.set(true);
    this.http
      .post<BankStatementDetail>(
        `${API_BASE}/tenant/accounting/bank-statements/${statementId}/complete`,
        {},
      )
      .subscribe({
        next: (detail) => {
          const matchedCount = detail.lines.filter((line) => line.matchedJournalEntryId).length;
          this.bankStatementDetail.set({
            ...detail,
            lineCount: detail.lines.length,
            matchedCount,
          });
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Reconciliation failed');
          this.busy.set(false);
        },
      });
  }

  openPayslips(runId: string) {
    this.error.set('');
    this.busy.set(true);
    this.http.get<PayslipRow[]>(`${API_BASE}/tenant/payroll/runs/${runId}/payslips`).subscribe({
      next: (rows) => {
        this.payslips.set(rows);
        this.financePanel.set('payslips');
        this.busy.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Could not load payslips');
        this.busy.set(false);
      },
    });
  }

  downloadPayslip(runId: string, itemId: string) {
    this.busy.set(true);
    this.http
      .get(`${API_BASE}/tenant/payroll/runs/${runId}/payslips/${itemId}/pdf`, { responseType: 'blob' })
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = `payslip-${itemId}.pdf`;
          anchor.click();
          URL.revokeObjectURL(url);
          this.busy.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Payslip download failed');
          this.busy.set(false);
        },
      });
  }

  createPayroll() {
    const branchId = this.branches.branchId();
    if (!branchId || this.payrollForm.invalid) {
      return;
    }
    const value = this.payrollForm.getRawValue();
    const item: Record<string, unknown> = {
      staffUserId: value.staffUserId,
      grossMinor: Number(value.grossMinor),
    };
    if (value.netMinor !== '') {
      item['netMinor'] = Number(value.netMinor);
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/payroll/runs`, {
        branchId,
        periodLabel: value.periodLabel,
        currency: 'NGN',
        items: [item],
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Payroll create failed');
          this.busy.set(false);
        },
      });
  }

  async executePayout(runId: string) {
    const ok = await this.confirm.ask({
      title: 'Pay out payroll?',
      message: 'This sends live transfer instructions for the approved run. Only continue if bank details are correct.',
      confirmLabel: 'Pay out now',
      tone: 'danger',
    });
    if (!ok) {
      return;
    }
    this.busy.set(true);
    this.http.post(`${API_BASE}/tenant/payments/payroll/payouts`, { runId }).subscribe({
      next: () => {
        this.busy.set(false);
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Payout failed');
        this.busy.set(false);
      },
    });
  }

  upsertInventory() {
    const branchId = this.branches.branchId();
    if (!branchId || this.inventoryForm.invalid) {
      return;
    }
    const value = this.inventoryForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/ops/inventory/items`, {
        branchId,
        sku: slugifyCode(value.name, 'sku'),
        name: value.name,
        quantityOnHand: Number(value.quantityOnHand),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Inventory failed');
          this.busy.set(false);
        },
      });
  }

  recordMovement() {
    const branchId = this.branches.branchId();
    if (!branchId || this.movementForm.invalid) {
      return;
    }
    const value = this.movementForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/ops/inventory/movements`, {
        itemId: value.itemId,
        branchId,
        movementType: value.movementType,
        quantity: Number(value.quantity),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Movement failed');
          this.busy.set(false);
        },
      });
  }

  onRouteNameInput() {
    const name = this.routeForm.controls.name.value;
    this.routeForm.controls.code.setValue(slugifyCode(name, 'route'));
  }

  upsertVehicle() {
    const branchId = this.branches.branchId();
    if (!branchId || this.vehicleForm.invalid) {
      return;
    }
    const value = this.vehicleForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/ops/transport/vehicles`, {
        branchId,
        plateNumber: value.plateNumber.trim(),
        label: value.label.trim(),
        capacity: Number(value.capacity),
        active: true,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.vehicleForm.reset({ plateNumber: '', label: '', capacity: 30 });
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Vehicle save failed');
          this.busy.set(false);
        },
      });
  }

  upsertRoute() {
    const branchId = this.branches.branchId();
    if (!branchId || this.routeForm.invalid) {
      return;
    }
    const value = this.routeForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/ops/transport/routes`, {
        branchId,
        code: value.code.trim() || slugifyCode(value.name, 'route'),
        name: value.name.trim(),
        vehicleId: value.vehicleId || undefined,
        ...(value.departureTime.trim() ? { departureTime: value.departureTime.trim() } : {}),
        active: true,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.routeForm.reset({ name: '', code: '', vehicleId: '', departureTime: '' });
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Route save failed');
          this.busy.set(false);
        },
      });
  }

  assignTransportStudent() {
    if (this.transportAssignForm.invalid) {
      return;
    }
    const value = this.transportAssignForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/ops/transport/assignments`, {
        routeId: value.routeId,
        studentId: value.studentId,
        ...(value.pickupPoint.trim() ? { pickupPoint: value.pickupPoint.trim() } : {}),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.transportAssignForm.reset({ routeId: '', studentId: '', pickupPoint: '' });
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Transport assign failed');
          this.busy.set(false);
        },
      });
  }
}
