import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ConfirmService, ModalComponent, PageHeaderComponent } from '@plentywise/ui';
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

interface StudentOption {
  id: string;
  firstName: string;
  lastName: string;
}

@Component({
  selector: 'pw-campus-page',
  standalone: true,
  imports: [ReactiveFormsModule, ModalComponent, PageHeaderComponent],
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
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'hostel'" (click)="tab.set('hostel')">Hostel</button>
        }
        @if (institution.clinic() && auth.hasPermission('ops.clinic.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'clinic'" (click)="tab.set('clinic')">Clinic</button>
        }
        @if (institution.library() && auth.hasPermission('ops.library.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'library'" (click)="tab.set('library')">Library</button>
        }
        @if (institution.procurement() && auth.hasPermission('ops.procurement.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'procurement'" (click)="tab.set('procurement')">Procurement</button>
        }
        @if (institution.website() && auth.hasPermission('ops.website.view')) {
          <button type="button" class="pw-tab" [class.is-active]="tab() === 'website'" (click)="tab.set('website')">Website</button>
        }
      </div>

      @if (tab() === 'hostel') {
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
                        <button type="button" class="pw-button pw-button-secondary" (click)="decide(row.id, 'approved')">Approve</button>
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
    </div>

    <pw-modal [open]="open() === 'room'" title="Hostel room" (closed)="open.set(null)">
      <form class="pw-form" [formGroup]="roomForm" (ngSubmit)="saveRoom()">
        <label class="pw-field"><span>Name</span><input formControlName="name" (input)="roomForm.patchValue({ code: slugifyCode($any($event.target).value) })" /></label>
        <label class="pw-field"><span>Capacity</span><input type="number" formControlName="capacity" /></label>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="roomForm.invalid || busy()">Save</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="open() === 'allocate'" title="Allocate bed" (closed)="open.set(null)">
      <form class="pw-form" [formGroup]="allocForm" (ngSubmit)="saveAlloc()">
        <label class="pw-field">
          <span>Room</span>
          <select formControlName="roomId">
            <option value="">Select room</option>
            @for (row of hostel(); track row.id) {
              <option [value]="row.id">{{ row.name }}</option>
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
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="allocForm.invalid || busy()">Allocate</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="open() === 'visit'" title="Clinic visit" (closed)="open.set(null)">
      <form class="pw-form" [formGroup]="visitForm" (ngSubmit)="saveVisit()">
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
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="visitForm.invalid || busy()">Record</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="open() === 'book'" title="Library title" (closed)="open.set(null)">
      <form class="pw-form" [formGroup]="bookForm" (ngSubmit)="saveBook()">
        <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
        <label class="pw-field"><span>Barcode</span><input formControlName="barcode" /></label>
        <label class="pw-field"><span>Copies</span><input type="number" formControlName="copies" /></label>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="bookForm.invalid || busy()">Save</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="open() === 'loan'" title="Loan copy" (closed)="open.set(null)">
      <form class="pw-form" [formGroup]="loanForm" (ngSubmit)="saveLoan()">
        <label class="pw-field">
          <span>Item</span>
          <select formControlName="itemId">
            <option value="">Select title</option>
            @for (row of library(); track row.id) {
              <option [value]="row.id">{{ row.title }}</option>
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
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="loanForm.invalid || busy()">Loan</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="open() === 'procure'" title="Procurement request" (closed)="open.set(null)">
      <form class="pw-form" [formGroup]="procureForm" (ngSubmit)="saveProcure()">
        <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
        <label class="pw-field"><span>Amount (naira)</span><input type="number" formControlName="amountNaira" /></label>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="procureForm.invalid || busy()">Submit</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="open() === 'page'" title="Website page" (closed)="open.set(null)">
      <form class="pw-form" [formGroup]="pageForm" (ngSubmit)="savePage()">
        <label class="pw-field"><span>Title</span><input formControlName="title" (input)="pageForm.patchValue({ slug: slugifyCode($any($event.target).value, 'home') })" /></label>
        <label class="pw-field"><span>Body</span><textarea rows="5" formControlName="bodyText"></textarea></label>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="open.set(null)">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="pageForm.invalid || busy()">Publish</button>
        </div>
      </form>
    </pw-modal>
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

  readonly tab = signal<'hostel' | 'clinic' | 'library' | 'procurement' | 'website'>('hostel');
  readonly open = signal<string | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly hostel = signal<HostelRoom[]>([]);
  readonly clinic = signal<ClinicVisit[]>([]);
  readonly library = signal<LibraryItem[]>([]);
  readonly procurement = signal<ProcurementRow[]>([]);
  readonly website = signal<WebsitePage[]>([]);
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
}
