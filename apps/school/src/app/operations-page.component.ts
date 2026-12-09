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

interface GeofenceZone {
  id: string;
  name: string;
  branchId: string;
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

@Component({
  selector: 'pw-operations-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent],
  template: `
    <pw-page-header
      brand="Operations"
      title="Attendance & finance"
      subtitle="Live attendance, geofence zones, fee invoices, payroll drafts, and inventory — branch-scoped and entitlement-gated."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <section class="pw-group pw-glass">
      <header class="pw-group-head"><h2>Branch context</h2></header>
      <form class="pw-form" [formGroup]="branchForm">
        <label class="pw-field">
          <span>Branch</span>
          <select formControlName="branchId">
            <option value="">Select branch</option>
            @for (branch of branches(); track branch.id) {
              <option [value]="branch.id">{{ branch.name }}</option>
            }
          </select>
        </label>
      </form>
    </section>

    @if (auth.hasPermission('attendance.records.view') || auth.hasPermission('attendance.students.record')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Attendance</h2></header>
        @if (auth.hasPermission('attendance.students.record')) {
          <form class="pw-form" [formGroup]="attendanceForm" (ngSubmit)="recordAttendance()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Subject type</span>
                <select formControlName="subjectType">
                  <option value="student">Student</option>
                  <option value="staff">Staff</option>
                </select>
              </label>
              <label class="pw-field">
                <span>Subject id</span>
                <input formControlName="subjectId" placeholder="UUID" />
              </label>
              <label class="pw-field">
                <span>Event</span>
                <select formControlName="eventType">
                  <option value="check_in">Check in</option>
                  <option value="check_out">Check out</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                </select>
              </label>
              <label class="pw-field">
                <span>Latitude</span>
                <input type="number" step="any" formControlName="latitude" />
              </label>
              <label class="pw-field">
                <span>Longitude</span>
                <input type="number" step="any" formControlName="longitude" />
              </label>
            </div>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="attendanceForm.invalid || busy()">
              Record event
            </button>
          </form>
        }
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
    }

    @if (auth.hasPermission('attendance.zones.configure')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Geofence zones</h2></header>
        <form class="pw-form" [formGroup]="geofenceForm" (ngSubmit)="createGeofence()">
          <div class="pw-inset">
            <label class="pw-field"><span>Name</span><input formControlName="name" /></label>
            <label class="pw-field"><span>Latitude</span><input type="number" step="any" formControlName="latitude" /></label>
            <label class="pw-field"><span>Longitude</span><input type="number" step="any" formControlName="longitude" /></label>
            <label class="pw-field"><span>Radius (m)</span><input type="number" formControlName="radiusMeters" /></label>
          </div>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="geofenceForm.invalid || busy()">
            Add zone
          </button>
        </form>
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

    @if (auth.hasPermission('fees.invoices.view') || auth.hasPermission('fees.invoices.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Fee invoices</h2></header>
        @if (auth.hasPermission('fees.invoices.manage')) {
          <form class="pw-form" [formGroup]="invoiceForm" (ngSubmit)="createInvoice()">
            <div class="pw-inset">
              <label class="pw-field"><span>Number</span><input formControlName="invoiceNumber" /></label>
              <label class="pw-field"><span>Description</span><input formControlName="description" /></label>
              <label class="pw-field"><span>Amount (minor)</span><input type="number" formControlName="amountMinor" /></label>
            </div>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="invoiceForm.invalid || busy()">
              Create invoice
            </button>
          </form>
        }
        <ul class="pw-list">
          @for (invoice of invoices(); track invoice.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ invoice.invoiceNumber }}</strong>
                <span>{{ invoice.description }} · {{ invoice.amountMinor }} · {{ invoice.status }}</span>
              </div>
            </li>
          }
        </ul>
      </section>
    }

    @if (auth.hasPermission('fees.structures.view') || auth.hasPermission('fees.structures.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Fee structures</h2></header>
        @if (auth.hasPermission('fees.structures.manage')) {
          <form class="pw-form" [formGroup]="structureForm" (ngSubmit)="createStructure()">
            <div class="pw-inset">
              <label class="pw-field"><span>Code</span><input formControlName="code" /></label>
              <label class="pw-field"><span>Name</span><input formControlName="name" /></label>
              <label class="pw-field"><span>Amount (minor)</span><input type="number" formControlName="amountMinor" /></label>
              <label class="pw-field">
                <span>Frequency</span>
                <select formControlName="frequency">
                  <option value="once">Once</option>
                  <option value="term">Term</option>
                  <option value="session">Session</option>
                  <option value="month">Month</option>
                </select>
              </label>
            </div>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="structureForm.invalid || busy()">
              Add structure
            </button>
          </form>
        }
        <ul class="pw-list">
          @for (structure of structures(); track structure.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ structure.code }}</strong>
                <span>{{ structure.name }} · {{ structure.amountMinor }} · {{ structure.frequency }}</span>
              </div>
            </li>
          }
        </ul>
      </section>
    }

    @if (auth.hasPermission('expenses.claims.view') || auth.hasPermission('expenses.claims.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Expenses</h2></header>
        @if (auth.hasPermission('expenses.claims.manage')) {
          <form class="pw-form" [formGroup]="expenseForm" (ngSubmit)="createExpense()">
            <div class="pw-inset">
              <label class="pw-field"><span>Description</span><input formControlName="description" /></label>
              <label class="pw-field"><span>Amount (minor)</span><input type="number" formControlName="amountMinor" /></label>
            </div>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="expenseForm.invalid || busy()">
              Submit claim
            </button>
          </form>
        }
        <ul class="pw-list">
          @for (claim of expenses(); track claim.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ claim.description }}</strong>
                <span>{{ claim.amountMinor }} · {{ claim.status }}</span>
              </div>
              @if (claim.status === 'submitted' && auth.hasPermission('expenses.claims.approve')) {
                <button type="button" class="pw-button pw-button-secondary" (click)="approveExpense(claim.id)">
                  Approve
                </button>
              }
            </li>
          }
        </ul>
      </section>
    }

    @if (auth.hasPermission('accounting.journals.view')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Ledger</h2></header>
        <ul class="pw-list">
          @for (entry of journals(); track entry.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ entry.entryNumber }}</strong>
                <span>{{ entry.memo || '—' }} · Dr {{ entry.debitMinor }} / Cr {{ entry.creditMinor }} · {{ entry.postedOn }}</span>
              </div>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No journal entries.</span></div></li>
          }
        </ul>
      </section>
    }

    @if (auth.hasPermission('payroll.runs.view') || auth.hasPermission('payroll.runs.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Payroll</h2></header>
        <ul class="pw-list">
          @for (run of payroll(); track run.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ run.periodLabel }}</strong>
                <span>{{ run.status }} · net {{ run.totalNetMinor }}</span>
              </div>
              @if (run.status === 'draft' && auth.hasPermission('payroll.runs.approve')) {
                <button type="button" class="pw-button pw-button-secondary" (click)="approvePayroll(run.id)">
                  Approve
                </button>
              }
            </li>
          }
        </ul>
      </section>
    }

    @if (auth.hasPermission('ops.inventory.view') || auth.hasPermission('ops.inventory.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Inventory</h2></header>
        @if (auth.hasPermission('ops.inventory.manage')) {
          <form class="pw-form" [formGroup]="inventoryForm" (ngSubmit)="upsertInventory()">
            <div class="pw-inset">
              <label class="pw-field"><span>SKU</span><input formControlName="sku" /></label>
              <label class="pw-field"><span>Name</span><input formControlName="name" /></label>
              <label class="pw-field"><span>Qty</span><input type="number" formControlName="quantityOnHand" /></label>
            </div>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="inventoryForm.invalid || busy()">
              Upsert item
            </button>
          </form>
        }
        <ul class="pw-list">
          @for (item of inventory(); track item.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ item.sku }}</strong>
                <span>{{ item.name }} · {{ item.quantityOnHand }}</span>
              </div>
            </li>
          }
        </ul>
      </section>
    }
  `,
})
export class OperationsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly branches = signal<BranchSummary[]>([]);
  readonly attendance = signal<AttendanceEvent[]>([]);
  readonly geofences = signal<GeofenceZone[]>([]);
  readonly invoices = signal<FeeInvoice[]>([]);
  readonly structures = signal<FeeStructure[]>([]);
  readonly expenses = signal<ExpenseClaim[]>([]);
  readonly journals = signal<JournalEntry[]>([]);
  readonly payroll = signal<PayrollRun[]>([]);
  readonly inventory = signal<InventoryItem[]>([]);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  readonly branchForm = this.fb.nonNullable.group({
    branchId: ['', Validators.required],
  });

  readonly attendanceForm = this.fb.nonNullable.group({
    subjectType: ['student' as 'student' | 'staff', Validators.required],
    subjectId: ['', Validators.required],
    eventType: ['check_in', Validators.required],
    latitude: [0 as number | null],
    longitude: [0 as number | null],
  });

  readonly geofenceForm = this.fb.nonNullable.group({
    name: ['Campus gate', Validators.required],
    latitude: [9.0579, Validators.required],
    longitude: [7.4951, Validators.required],
    radiusMeters: [150, Validators.required],
  });

  readonly invoiceForm = this.fb.nonNullable.group({
    invoiceNumber: ['', Validators.required],
    description: ['Tuition', Validators.required],
    amountMinor: [0, Validators.required],
  });

  readonly structureForm = this.fb.nonNullable.group({
    code: ['tuition', Validators.required],
    name: ['Tuition', Validators.required],
    amountMinor: [50000, Validators.required],
    frequency: ['term' as 'once' | 'term' | 'session' | 'month', Validators.required],
  });

  readonly expenseForm = this.fb.nonNullable.group({
    description: ['Supplies', Validators.required],
    amountMinor: [1000, Validators.required],
  });

  readonly inventoryForm = this.fb.nonNullable.group({
    sku: ['', Validators.required],
    name: ['', Validators.required],
    quantityOnHand: [0, Validators.required],
  });

  ngOnInit() {
    if (this.auth.hasPermission('organization.branches.view')) {
      this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
        next: (rows) => {
          this.branches.set(rows);
          if (rows[0]) {
            this.branchForm.patchValue({ branchId: rows[0].id });
            this.reload();
          }
        },
      });
    }
    this.branchForm.controls.branchId.valueChanges.subscribe(() => this.reload());
  }

  reload() {
    const branchId = this.branchForm.value.branchId;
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
    if (this.auth.hasPermission('ops.inventory.view')) {
      this.http
        .get<InventoryItem[]>(`${API_BASE}/tenant/ops/inventory/items`, { params })
        .subscribe({ next: (rows) => this.inventory.set(rows) });
    }
  }

  recordAttendance() {
    const branchId = this.branchForm.value.branchId;
    if (!branchId || this.attendanceForm.invalid) {
      return;
    }
    const value = this.attendanceForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/attendance/events`, {
        branchId,
        subjectType: value.subjectType,
        subjectId: value.subjectId,
        eventType: value.eventType,
        latitude: value.latitude ?? undefined,
        longitude: value.longitude ?? undefined,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Attendance failed');
          this.busy.set(false);
        },
      });
  }

  createGeofence() {
    const branchId = this.branchForm.value.branchId;
    if (!branchId || this.geofenceForm.invalid) {
      return;
    }
    const value = this.geofenceForm.getRawValue();
    this.busy.set(true);
    this.http.post(`${API_BASE}/tenant/attendance/geofences`, { branchId, ...value }).subscribe({
      next: () => {
        this.busy.set(false);
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Geofence failed');
        this.busy.set(false);
      },
    });
  }

  createInvoice() {
    const branchId = this.branchForm.value.branchId;
    if (!branchId || this.invoiceForm.invalid) {
      return;
    }
    const value = this.invoiceForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/fees/invoices`, {
        branchId,
        invoiceNumber: value.invoiceNumber,
        description: value.description,
        amountMinor: Number(value.amountMinor),
        currency: 'NGN',
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Invoice failed');
          this.busy.set(false);
        },
      });
  }

  createStructure() {
    const branchId = this.branchForm.value.branchId;
    if (!branchId || this.structureForm.invalid) {
      return;
    }
    const value = this.structureForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/fees/structures`, {
        branchId,
        code: value.code,
        name: value.name,
        amountMinor: Number(value.amountMinor),
        currency: 'NGN',
        frequency: value.frequency,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Structure failed');
          this.busy.set(false);
        },
      });
  }

  createExpense() {
    const branchId = this.branchForm.value.branchId;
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
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Expense failed');
          this.busy.set(false);
        },
      });
  }

  approveExpense(claimId: string) {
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

  approvePayroll(runId: string) {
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

  upsertInventory() {
    const branchId = this.branchForm.value.branchId;
    if (!branchId || this.inventoryForm.invalid) {
      return;
    }
    const value = this.inventoryForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/ops/inventory/items`, {
        branchId,
        sku: value.sku,
        name: value.name,
        quantityOnHand: Number(value.quantityOnHand),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Inventory failed');
          this.busy.set(false);
        },
      });
  }
}
