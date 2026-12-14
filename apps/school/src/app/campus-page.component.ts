import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ConfirmService, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { InstitutionProfileService } from './institution-profile.service';
import { BranchContextService } from './branch-context.service';
import { slugifyCode } from './form-helpers';

interface HostelRoom {
  id: string;
  code: string;
  name: string;
  capacity: number;
  occupied: number;
}

interface ClinicVisit {
  id: string;
  studentName: string;
  complaint: string;
  visitedAt: string;
}

interface LibraryItem {
  id: string;
  barcode: string;
  title: string;
  copies: number;
  onLoan: number;
}

interface ProcurementRow {
  id: string;
  title: string;
  amountMinor: number;
  status: string;
}

interface WebsitePage {
  id: string;
  slug: string;
  title: string;
  bodyText: string;
  published: boolean;
}

interface FieldVisitRow {
  id: string;
  visitedOn: string;
  inspectorName: string;
  scorePercent: number | null;
  withinGeofence: boolean | null;
  offlineSynced: boolean;
}

interface StudentOption {
  id: string;
  firstName: string;
  lastName: string;
}

@Component({
  selector: 'pw-campus-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent],
  template: `
    <div class="pw-page">
      <pw-page-header
        title="Campus operations"
        subtitle="Hostel, clinic, library, procurement and the public school site."
      />
      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }
      <div class="pw-tabs" role="tablist">
        @if (institution.hostel() && auth.hasPermission('ops.hostel.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'hostel'" (click)="switchTab('hostel')">Hostel</button>
        }
        @if (institution.clinic() && auth.hasPermission('ops.clinic.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'clinic'" (click)="switchTab('clinic')">Clinic</button>
        }
        @if (institution.library() && auth.hasPermission('ops.library.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'library'" (click)="switchTab('library')">Library</button>
        }
        @if (institution.procurement() && auth.hasPermission('ops.procurement.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'procurement'" (click)="switchTab('procurement')">Procurement</button>
        }
        @if (institution.website() && auth.hasPermission('ops.website.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'website'" (click)="switchTab('website')">Website</button>
        }
        @if (auth.hasPermission('field.visits.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'field'" (click)="switchTab('field')">Field visits</button>
        }
      </div>

      @if (tab() === 'hostel') {
        @if (open() === 'room' && auth.hasPermission('ops.hostel.manage')) {
          <section class="pw-form-panel" aria-label="Hostel room form">
            <div class="pw-form-panel-head">
              <div>
                <h2>Add hostel room</h2>
                <p>Capacity is enforced when beds are allocated.</p>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Close</button>
            </div>
            <form class="pw-form" [formGroup]="roomForm" (ngSubmit)="saveRoom()">
              <div class="pw-form-grid">
                <label class="pw-field"><span>Name</span><input formControlName="name" (input)="roomForm.patchValue({ code: slugifyCode($any($event.target).value) })" /></label>
                <label class="pw-field"><span>Capacity</span><input type="number" formControlName="capacity" min="1" /></label>
              </div>
              <div class="pw-form-actions">
                <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
                <button class="pw-button pw-button-primary" type="submit" [disabled]="roomForm.invalid || busy()">Save room</button>
              </div>
            </form>
          </section>
        }
        @if (open() === 'allocate' && auth.hasPermission('ops.hostel.manage')) {
          <section class="pw-form-panel" aria-label="Bed allocation form">
            <div class="pw-form-panel-head">
              <div>
                <h2>Allocate bed</h2>
                <p>Assign a student to a room with free capacity.</p>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Close</button>
            </div>
            <form class="pw-form" [formGroup]="allocForm" (ngSubmit)="saveAlloc()">
              <div class="pw-form-grid">
                <label class="pw-field">
                  <span>Room</span>
                  <select formControlName="roomId">
                    <option value="">Select room</option>
                    @for (row of hostel(); track row.id) {
                      <option [value]="row.id">{{ row.name }} ({{ row.occupied }}/{{ row.capacity }})</option>
                    }
                  </select>
                </label>
                <label class="pw-field">
                  <span>Student</span>
                  <select formControlName="studentId">
                    <option value="">Select student</option>
                    @for (row of students(); track row.id) {
                      <option [value]="row.id">{{ row.firstName }} {{ row.lastName }}</option>
                    }
                  </select>
                </label>
              </div>
              <div class="pw-form-actions">
                <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
                <button class="pw-button pw-button-primary" type="submit" [disabled]="allocForm.invalid || busy()">Allocate</button>
              </div>
            </form>
          </section>
        }
        <section class="pw-table-section">
          <div class="pw-panel-actions">
            @if (auth.hasPermission('ops.hostel.manage')) {
              <button type="button" class="pw-button pw-button-secondary" (click)="open.set('allocate')">Allocate bed</button>
              <button type="button" class="pw-button pw-button-primary" (click)="open.set('room')">Add room</button>
            }
          </div>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Room</th><th>Occupancy</th></tr></thead>
              <tbody>
                @for (row of hostel(); track row.id) {
                  <tr>
                    <td><strong>{{ row.name }}</strong> <span>{{ row.code }}</span></td>
                    <td>{{ row.occupied }} / {{ row.capacity }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="2" class="pw-table-empty">No hostel rooms.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'clinic') {
        @if (open() === 'visit' && auth.hasPermission('ops.clinic.manage')) {
          <section class="pw-form-panel" aria-label="Clinic visit form">
            <div class="pw-form-panel-head">
              <div>
                <h2>Record clinic visit</h2>
                <p>Log the complaint for the selected student.</p>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Close</button>
            </div>
            <form class="pw-form" [formGroup]="visitForm" (ngSubmit)="saveVisit()">
              <div class="pw-form-grid">
                <label class="pw-field">
                  <span>Student</span>
                  <select formControlName="studentId">
                    <option value="">Select student</option>
                    @for (row of students(); track row.id) {
                      <option [value]="row.id">{{ row.firstName }} {{ row.lastName }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field"><span>Complaint</span><input formControlName="complaint" /></label>
              </div>
              <div class="pw-form-actions">
                <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
                <button class="pw-button pw-button-primary" type="submit" [disabled]="visitForm.invalid || busy()">Record</button>
              </div>
            </form>
          </section>
        }
        <section class="pw-table-section">
          <div class="pw-panel-actions">
            @if (auth.hasPermission('ops.clinic.manage')) {
              <button type="button" class="pw-button pw-button-primary" (click)="open.set('visit')">Record visit</button>
            }
          </div>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Student</th><th>Complaint</th><th>When</th></tr></thead>
              <tbody>
                @for (row of clinic(); track row.id) {
                  <tr>
                    <td>{{ row.studentName }}</td>
                    <td>{{ row.complaint }}</td>
                    <td>{{ row.visitedAt.slice(0, 16) }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="pw-table-empty">No clinic visits.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'library') {
        @if (open() === 'book' && auth.hasPermission('ops.library.manage')) {
          <section class="pw-form-panel" aria-label="Library title form">
            <div class="pw-form-panel-head">
              <div>
                <h2>Add library title</h2>
                <p>Barcode must be unique for the branch.</p>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Close</button>
            </div>
            <form class="pw-form" [formGroup]="bookForm" (ngSubmit)="saveBook()">
              <div class="pw-form-grid">
                <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
                <label class="pw-field"><span>Barcode</span><input formControlName="barcode" /></label>
                <label class="pw-field"><span>Copies</span><input type="number" formControlName="copies" min="1" /></label>
              </div>
              <div class="pw-form-actions">
                <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
                <button class="pw-button pw-button-primary" type="submit" [disabled]="bookForm.invalid || busy()">Save</button>
              </div>
            </form>
          </section>
        }
        @if (open() === 'loan' && auth.hasPermission('ops.library.manage')) {
          <section class="pw-form-panel" aria-label="Library loan form">
            <div class="pw-form-panel-head">
              <div>
                <h2>Loan a copy</h2>
                <p>Available copies are reduced while the loan is open.</p>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Close</button>
            </div>
            <form class="pw-form" [formGroup]="loanForm" (ngSubmit)="saveLoan()">
              <div class="pw-form-grid">
                <label class="pw-field">
                  <span>Item</span>
                  <select formControlName="itemId">
                    <option value="">Select title</option>
                    @for (row of library(); track row.id) {
                      <option [value]="row.id">{{ row.title }} ({{ row.onLoan }}/{{ row.copies }})</option>
                    }
                  </select>
                </label>
                <label class="pw-field">
                  <span>Student</span>
                  <select formControlName="studentId">
                    <option value="">Select student</option>
                    @for (row of students(); track row.id) {
                      <option [value]="row.id">{{ row.firstName }} {{ row.lastName }}</option>
                    }
                  </select>
                </label>
              </div>
              <div class="pw-form-actions">
                <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
                <button class="pw-button pw-button-primary" type="submit" [disabled]="loanForm.invalid || busy()">Loan</button>
              </div>
            </form>
          </section>
        }
        <section class="pw-table-section">
          <div class="pw-panel-actions">
            @if (auth.hasPermission('ops.library.manage')) {
              <button type="button" class="pw-button pw-button-secondary" (click)="open.set('loan')">Loan copy</button>
              <button type="button" class="pw-button pw-button-primary" (click)="open.set('book')">Add title</button>
            }
          </div>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Title</th><th>Copies</th></tr></thead>
              <tbody>
                @for (row of library(); track row.id) {
                  <tr>
                    <td><strong>{{ row.title }}</strong> <span>{{ row.barcode }}</span></td>
                    <td>{{ row.onLoan }} on loan / {{ row.copies }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="2" class="pw-table-empty">No catalogue items.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'procurement') {
        @if (open() === 'procure' && auth.hasPermission('ops.procurement.manage')) {
          <section class="pw-form-panel" aria-label="Procurement request form">
            <div class="pw-form-panel-head">
              <div>
                <h2>New procurement request</h2>
                <p>Submitted requests need a separate approver.</p>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Close</button>
            </div>
            <form class="pw-form" [formGroup]="procureForm" (ngSubmit)="saveProcure()">
              <div class="pw-form-grid">
                <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
                <label class="pw-field"><span>Amount (naira)</span><input type="number" formControlName="amountNaira" min="1" step="0.01" /></label>
              </div>
              <div class="pw-form-actions">
                <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
                <button class="pw-button pw-button-primary" type="submit" [disabled]="procureForm.invalid || busy()">Submit</button>
              </div>
            </form>
          </section>
        }
        <section class="pw-table-section">
          <div class="pw-panel-actions">
            @if (auth.hasPermission('ops.procurement.manage')) {
              <button type="button" class="pw-button pw-button-primary" (click)="open.set('procure')">New request</button>
            }
          </div>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Request</th><th>Amount</th><th>Status</th><th></th></tr></thead>
              <tbody>
                @for (row of procurement(); track row.id) {
                  <tr>
                    <td>{{ row.title }}</td>
                    <td>{{ (row.amountMinor / 100).toFixed(2) }}</td>
                    <td>{{ row.status }}</td>
                    <td>
                      @if (auth.hasPermission('ops.procurement.approve') && row.status === 'submitted') {
                        <div class="pw-cell-actions">
                          <button type="button" class="pw-button pw-button-secondary" (click)="decide(row.id, 'approved')">Approve</button>
                          <button type="button" class="pw-button pw-button-secondary" (click)="decide(row.id, 'rejected')">Reject</button>
                        </div>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No procurement requests.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'website') {
        @if (open() === 'page' && auth.hasPermission('ops.website.manage')) {
          <section class="pw-form-panel" aria-label="Website page form">
            <div class="pw-form-panel-head">
              <div>
                <h2>Publish website page</h2>
                <p>Public pages use the school site branding.</p>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Close</button>
            </div>
            <form class="pw-form" [formGroup]="pageForm" (ngSubmit)="savePage()">
              <div class="pw-form-grid">
                <label class="pw-field"><span>Title</span><input formControlName="title" (input)="pageForm.patchValue({ slug: slugifyCode($any($event.target).value, 'home') })" /></label>
                <label class="pw-field pw-field-span"><span>Body</span><textarea rows="5" formControlName="bodyText"></textarea></label>
              </div>
              <div class="pw-form-actions">
                <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
                <button class="pw-button pw-button-primary" type="submit" [disabled]="pageForm.invalid || busy()">Publish</button>
              </div>
            </form>
          </section>
        }
        <section class="pw-table-section">
          <div class="pw-panel-actions">
            @if (auth.hasPermission('ops.website.manage')) {
              <button type="button" class="pw-button pw-button-primary" (click)="open.set('page')">Publish page</button>
            }
          </div>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Slug</th><th>Title</th><th>Published</th></tr></thead>
              <tbody>
                @for (row of website(); track row.id) {
                  <tr>
                    <td>{{ row.slug }}</td>
                    <td>{{ row.title }}</td>
                    <td>{{ row.published ? 'Yes' : 'No' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="pw-table-empty">No website pages.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'field' && auth.hasPermission('field.visits.view')) {
        <section class="pw-table-section">
          <header class="pw-table-section-head">
            <div>
              <h2>Field inspection visits</h2>
              <p>LGEA / SUBEB visits with geofence validation (FLD-01/02).</p>
            </div>
            @if (auth.hasPermission('field.visits.manage')) {
              <button type="button" class="pw-button pw-button-primary" (click)="open.set('field')">Record visit</button>
            }
          </header>
          @if (open() === 'field' && auth.hasPermission('field.visits.manage')) {
            <form class="pw-form pw-form-panel" [formGroup]="fieldVisitForm" (ngSubmit)="saveFieldVisit()">
              <div class="pw-form-grid">
                <label class="pw-field"><span>Inspector</span><input formControlName="inspectorName" /></label>
                <label class="pw-field"><span>Visit date</span><input type="date" formControlName="visitedOn" /></label>
                <label class="pw-field"><span>Score %</span><input type="number" formControlName="scorePercent" min="0" max="100" /></label>
                <label class="pw-field"><span>Latitude</span><input type="number" step="any" formControlName="latitude" /></label>
                <label class="pw-field"><span>Longitude</span><input type="number" step="any" formControlName="longitude" /></label>
              </div>
              <label class="pw-field"><span>Notes</span><textarea rows="3" formControlName="notes"></textarea></label>
              <div class="pw-modal-actions">
                <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
                <button type="submit" class="pw-button pw-button-primary" [disabled]="fieldVisitForm.invalid || busy()">Save</button>
              </div>
            </form>
          }
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Date</th><th>Inspector</th><th>Score</th><th>Geofence</th><th>Offline</th></tr></thead>
              <tbody>
                @for (row of fieldVisits(); track row.id) {
                  <tr>
                    <td>{{ row.visitedOn }}</td>
                    <td>{{ row.inspectorName }}</td>
                    <td>{{ row.scorePercent ?? '—' }}</td>
                    <td>{{ row.withinGeofence === null ? '—' : row.withinGeofence ? 'Inside' : 'Outside' }}</td>
                    <td>{{ row.offlineSynced ? 'Synced' : 'Live' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="pw-table-empty">No visits recorded.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    </div>
  `,
})
export class CampusPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  readonly institution = inject(InstitutionProfileService);
  readonly branches = inject(BranchContextService);
  readonly slugifyCode = slugifyCode;

  readonly tab = signal<'hostel' | 'clinic' | 'library' | 'procurement' | 'website' | 'field'>('hostel');
  readonly open = signal<string | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly hostel = signal<HostelRoom[]>([]);
  readonly clinic = signal<ClinicVisit[]>([]);
  readonly library = signal<LibraryItem[]>([]);
  readonly procurement = signal<ProcurementRow[]>([]);
  readonly website = signal<WebsitePage[]>([]);
  readonly fieldVisits = signal<FieldVisitRow[]>([]);
  readonly students = signal<StudentOption[]>([]);

  readonly roomForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    code: ['room', Validators.required],
    capacity: [4, Validators.required],
  });
  readonly allocForm = this.fb.nonNullable.group({
    roomId: ['', Validators.required],
    studentId: ['', Validators.required],
  });
  readonly visitForm = this.fb.nonNullable.group({
    studentId: ['', Validators.required],
    complaint: ['', Validators.required],
  });
  readonly bookForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    barcode: ['', Validators.required],
    copies: [1, Validators.required],
  });
  readonly loanForm = this.fb.nonNullable.group({
    itemId: ['', Validators.required],
    studentId: ['', Validators.required],
  });
  readonly procureForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    amountNaira: [1, Validators.required],
  });
  readonly pageForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    slug: ['home', Validators.required],
    bodyText: ['', Validators.required],
  });
  readonly fieldVisitForm = this.fb.nonNullable.group({
    inspectorName: ['', Validators.required],
    visitedOn: [new Date().toISOString().slice(0, 10), Validators.required],
    scorePercent: [null as number | null],
    latitude: [null as number | null],
    longitude: [null as number | null],
    notes: [''],
  });

  ngOnInit() {
    void this.branches.ensureLoaded();
    if (this.institution.library() && this.auth.hasPermission('ops.library.view')) {
      this.tab.set('library');
    }
    if (this.institution.clinic() && this.auth.hasPermission('ops.clinic.view')) {
      this.tab.set('clinic');
    }
    if (this.institution.hostel() && this.auth.hasPermission('ops.hostel.view')) {
      this.tab.set('hostel');
    }
    this.reload();
  }

  switchTab(next: 'hostel' | 'clinic' | 'library' | 'procurement' | 'website' | 'field') {
    this.tab.set(next);
    this.open.set(null);
  }

  private branchId() {
    return this.branches.branchId();
  }

  reload() {
    const branchId = this.branchId();
    if (!branchId) {
      return;
    }
    const params = { branchId };
    if (this.institution.hostel() && this.auth.hasPermission('ops.hostel.view')) {
      this.http.get<HostelRoom[]>(`${API_BASE}/tenant/ops/hostel/rooms`, { params }).subscribe({
        next: (rows) => this.hostel.set(rows),
        error: () => this.hostel.set([]),
      });
    }
    if (this.institution.clinic() && this.auth.hasPermission('ops.clinic.view')) {
      this.http.get<ClinicVisit[]>(`${API_BASE}/tenant/ops/clinic/visits`, { params }).subscribe({
        next: (rows) => this.clinic.set(rows),
        error: () => this.clinic.set([]),
      });
    }
    if (this.institution.library() && this.auth.hasPermission('ops.library.view')) {
      this.http.get<LibraryItem[]>(`${API_BASE}/tenant/ops/library/items`, { params }).subscribe({
        next: (rows) => this.library.set(rows),
        error: () => this.library.set([]),
      });
    }
    if (this.institution.procurement() && this.auth.hasPermission('ops.procurement.view')) {
      this.http.get<ProcurementRow[]>(`${API_BASE}/tenant/ops/procurement`, { params }).subscribe({
        next: (rows) => this.procurement.set(rows),
        error: () => this.procurement.set([]),
      });
    }
    if (this.auth.hasPermission('field.visits.view')) {
      this.http.get<FieldVisitRow[]>(`${API_BASE}/tenant/ops/field-visits`, { params }).subscribe({
        next: (rows) => this.fieldVisits.set(rows),
        error: () => this.fieldVisits.set([]),
      });
    }
    if (this.institution.website() && this.auth.hasPermission('ops.website.view')) {
      this.http.get<WebsitePage[]>(`${API_BASE}/tenant/ops/website/pages`).subscribe({
        next: (rows) => this.website.set(rows),
        error: () => this.website.set([]),
      });
    }
    this.http.get<StudentOption[]>(`${API_BASE}/tenant/students`, { params }).subscribe({
      next: (rows) => this.students.set(rows),
      error: () => this.students.set([]),
    });
  }

  private post(url: string, body: unknown) {
    this.busy.set(true);
    this.error.set('');
    this.http.post(url, body).subscribe({
      next: () => {
        this.busy.set(false);
        this.open.set(null);
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Request failed');
      },
    });
  }

  saveRoom() {
    const branchId = this.branchId();
    if (!branchId || this.roomForm.invalid) {
      return;
    }
    const value = this.roomForm.getRawValue();
    this.post(`${API_BASE}/tenant/ops/hostel/rooms`, { ...value, branchId });
  }

  saveAlloc() {
    if (this.allocForm.invalid) {
      return;
    }
    this.post(`${API_BASE}/tenant/ops/hostel/allocations`, this.allocForm.getRawValue());
  }

  saveVisit() {
    const branchId = this.branchId();
    if (!branchId || this.visitForm.invalid) {
      return;
    }
    this.post(`${API_BASE}/tenant/ops/clinic/visits`, { ...this.visitForm.getRawValue(), branchId });
  }

  saveBook() {
    const branchId = this.branchId();
    if (!branchId || this.bookForm.invalid) {
      return;
    }
    this.post(`${API_BASE}/tenant/ops/library/items`, { ...this.bookForm.getRawValue(), branchId });
  }

  saveLoan() {
    if (this.loanForm.invalid) {
      return;
    }
    this.post(`${API_BASE}/tenant/ops/library/loans`, this.loanForm.getRawValue());
  }

  saveProcure() {
    const branchId = this.branchId();
    if (!branchId || this.procureForm.invalid) {
      return;
    }
    const value = this.procureForm.getRawValue();
    this.post(`${API_BASE}/tenant/ops/procurement`, {
      branchId,
      title: value.title,
      amountMinor: Math.round(Number(value.amountNaira) * 100),
    });
  }

  savePage() {
    if (this.pageForm.invalid) {
      return;
    }
    this.post(`${API_BASE}/tenant/ops/website/pages`, { ...this.pageForm.getRawValue(), published: true });
  }

  async decide(id: string, decision: 'approved' | 'rejected') {
    const ok = await this.confirm.ask({
      title: decision === 'approved' ? 'Approve procurement?' : 'Reject procurement?',
      message:
        decision === 'approved'
          ? 'This marks the request as approved for purchasing follow-up.'
          : 'This rejects the procurement request.',
      confirmLabel: decision === 'approved' ? 'Approve' : 'Reject',
      tone: decision === 'approved' ? 'default' : 'danger',
    });
    if (!ok) {
      return;
    }
    this.post(`${API_BASE}/tenant/ops/procurement/${id}/decision`, { decision });
  }

  saveFieldVisit() {
    const branchId = this.branchId();
    if (!branchId || this.fieldVisitForm.invalid) {
      return;
    }
    const value = this.fieldVisitForm.getRawValue();
    this.post(`${API_BASE}/tenant/ops/field-visits`, {
      branchId,
      inspectorName: value.inspectorName,
      visitedOn: value.visitedOn,
      scorePercent: value.scorePercent ?? undefined,
      latitude: value.latitude ?? undefined,
      longitude: value.longitude ?? undefined,
      notes: value.notes || undefined,
      offlineSynced: false,
    });
  }
}
