import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { IconComponent, ModalComponent, PageHeaderComponent, SkeletonComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';

interface SchoolLetter {
  id: string;
  branchId: string | null;
  letterNumber: string;
  letterType: string;
  subject: string;
  bodyText: string;
  recipientName: string | null;
  recipientRef: string | null;
  status: string;
  qrPayload: string | null;
  qrDataUrl?: string | null;
  issuedOn: string | null;
  createdAt: string;
}

@Component({
  selector: 'pw-documents-page',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    PageHeaderComponent,
    IconComponent,
    ModalComponent,
    SkeletonComponent,
  ],
  template: `
    <div class="pw-page">
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Documents' }
        ]"
        title="Documents"
        subtitle="Issue Official Letters With Institution Branding And Verification QR."
      >
        <div class="pw-actions">
          @if (auth.hasPermission('documents.letters.manage')) {
            <button type="button" class="pw-button pw-button-primary" (click)="openCreate()">
              New Letter
            </button>
          }
        </div>
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }
      @if (notice()) {
        <p class="pw-banner" role="status">{{ notice() }}</p>
      }

      @if (loading()) {
        <pw-skeleton preset="list" [rows]="5" />
      } @else {
        <section class="pw-metrics" aria-label="Letters Summary">
          <article class="pw-metric" data-tone="green">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="mail" /></span>
            <span class="pw-metric-label">Letters</span>
            <strong class="pw-metric-value">{{ letters().length }}</strong>
            <span class="pw-metric-hint">Latest Campus Records</span>
          </article>
          <article class="pw-metric" data-tone="gold">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="lock" /></span>
            <span class="pw-metric-label">Issued</span>
            <strong class="pw-metric-value">{{ issuedCount() }}</strong>
            <span class="pw-metric-hint">Ready For Collection</span>
          </article>
        </section>

        <div class="pw-filters">
          <label class="pw-search pw-toolbar-grow">
            <pw-icon name="search" />
            <input
              type="search"
              [value]="query()"
              (input)="query.set($any($event.target).value || '')"
              placeholder="Search By Subject, Number, Or Recipient"
              aria-label="Search Letters"
            />
          </label>
        </div>

        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Subject</th>
                <th>Recipient</th>
                <th>Status</th>
                <th>Issued</th>
              </tr>
            </thead>
            <tbody>
              @for (letter of filtered(); track letter.id) {
                <tr (click)="select(letter)" class="pw-row-click">
                  <td>{{ letter.letterNumber }}</td>
                  <td>{{ letter.subject }}</td>
                  <td>{{ letter.recipientName || '—' }}</td>
                  <td>{{ letter.status }}</td>
                  <td>{{ letter.issuedOn || (letter.createdAt | date: 'mediumDate') }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="pw-table-empty">No Letters Yet.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        @if (selected(); as letter) {
          <section class="pw-panel" style="margin-top: 1rem">
            <header class="pw-fees-panel-head">
              <div>
                <h2>{{ letter.subject }}</h2>
                <p>{{ letter.letterNumber }} · {{ letter.letterType }}</p>
              </div>
            </header>
            <pre class="pw-letter-body">{{ letter.bodyText }}</pre>
            <footer class="pw-letter-foot">
              @if (letter.qrDataUrl) {
                <img [src]="letter.qrDataUrl" alt="Letter Verification Qr" width="120" height="120" />
              }
              <div>
                <strong>Verification Qr</strong>
                <p class="pw-hint">
                  {{ letter.qrPayload ? 'Scan To Verify This Letter.' : 'Qr Will Appear On Issued Letters.' }}
                </p>
              </div>
            </footer>
          </section>
        }
      }
    </div>

    <pw-modal
      [open]="modalOpen()"
      title="New Letter"
      subtitle="Create An Official School Letter For The Active Campus."
      (closed)="modalOpen.set(false)"
    >
      <form class="pw-form" [formGroup]="form" (ngSubmit)="createLetter()">
        <label class="pw-field">
          <span>Subject</span>
          <input formControlName="subject" maxlength="255" />
        </label>
        <label class="pw-field">
          <span>Letter Type</span>
          <input formControlName="letterType" maxlength="64" placeholder="general" />
        </label>
        <label class="pw-field">
          <span>Recipient Name</span>
          <input formControlName="recipientName" maxlength="255" />
        </label>
        <label class="pw-field pw-field-wide">
          <span>Body</span>
          <textarea formControlName="bodyText" rows="8" maxlength="20000"></textarea>
        </label>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="modalOpen.set(false)">
            Cancel
          </button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="form.invalid || busy()">
            {{ busy() ? 'Issuing…' : 'Issue Letter' }}
          </button>
        </div>
      </form>
    </pw-modal>
  `,
  styles: [
    `
      .pw-row-click {
        cursor: pointer;
      }
      .pw-row-click:hover {
        background: color-mix(in srgb, var(--pw-fill) 80%, var(--pw-elevated));
      }
      .pw-letter-body {
        margin: 0;
        padding: 1rem 1.1rem;
        white-space: pre-wrap;
        font-family: inherit;
        font-size: 0.92rem;
        line-height: 1.55;
        color: var(--pw-label);
      }
      .pw-letter-foot {
        display: flex;
        align-items: center;
        gap: 1rem;
        margin-top: 1rem;
        padding-top: 1rem;
        border-top: 1px dashed var(--pw-separator, #d8dce2);
      }
      .pw-letter-foot img {
        border-radius: 8px;
        border: 1px solid var(--pw-separator, #e2e5ea);
        background: #fff;
      }
      .pw-letter-foot strong {
        display: block;
        margin-bottom: 0.25rem;
      }
    `,
  ],
})
export class DocumentsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly branches = inject(BranchContextService);

  readonly letters = signal<SchoolLetter[]>([]);
  readonly selected = signal<SchoolLetter | null>(null);
  readonly query = signal('');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly modalOpen = signal(false);

  readonly form = this.fb.nonNullable.group({
    subject: ['', [Validators.required, Validators.minLength(2)]],
    letterType: ['general'],
    recipientName: [''],
    bodyText: ['', [Validators.required, Validators.minLength(2)]],
  });

  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) {
      return this.letters();
    }
    return this.letters().filter((letter) =>
      [letter.subject, letter.letterNumber, letter.recipientName ?? '', letter.letterType]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  });

  readonly issuedCount = computed(
    () => this.letters().filter((letter) => letter.status === 'issued').length,
  );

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
  }

  openCreate() {
    this.form.reset({
      subject: '',
      letterType: 'general',
      recipientName: '',
      bodyText: '',
    });
    this.modalOpen.set(true);
  }

  select(letter: SchoolLetter) {
    this.selected.set(letter);
  }

  createLetter() {
    if (this.form.invalid) {
      return;
    }
    const raw = this.form.getRawValue();
    this.busy.set(true);
    this.error.set('');
    this.http
      .post<SchoolLetter>(`${API_BASE}/tenant/documents/letters`, {
        branchId: this.branches.branchId() || undefined,
        subject: raw.subject.trim(),
        letterType: raw.letterType.trim() || 'general',
        recipientName: raw.recipientName.trim() || undefined,
        bodyText: raw.bodyText.trim(),
        status: 'issued',
      })
      .subscribe({
        next: (letter) => {
          this.busy.set(false);
          this.modalOpen.set(false);
          this.notice.set(`Letter ${letter.letterNumber} Issued.`);
          this.reload();
          this.selected.set(letter);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          const httpErr = err as { error?: { message?: string }; message?: string };
          this.error.set(httpErr?.error?.message ?? httpErr?.message ?? 'Could Not Issue Letter');
        },
      });
  }

  private reload() {
    this.loading.set(true);
    const params: Record<string, string> = {};
    const branchId = this.branches.branchId();
    if (branchId) {
      params['branchId'] = branchId;
    }
    this.http.get<SchoolLetter[]>(`${API_BASE}/tenant/documents/letters`, { params }).subscribe({
      next: (rows) => {
        this.letters.set(rows);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        const httpErr = err as { error?: { message?: string }; message?: string };
        this.error.set(httpErr?.error?.message ?? httpErr?.message ?? 'Could Not Load Letters');
      },
    });
  }
}
