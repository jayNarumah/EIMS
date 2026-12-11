import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { FrameComponent, IconComponent, PageHeaderComponent, SkeletonComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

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
  currency?: string;
  status: string;
  issuedOn: string;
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

@Component({
  selector: 'pw-home',
  standalone: true,
  imports: [FrameComponent, IconComponent, PageHeaderComponent, SkeletonComponent, RouterLink, RouterLinkActive],
  template: `
    <pw-frame product="Plentywise" workspace="Family">
      <nav pwNav aria-label="Primary">
        <a
          routerLink="/"
          routerLinkActive="is-active"
          [routerLinkActiveOptions]="{ exact: true }"
          class="pw-nav-item"
          data-tooltip="Home"
          (click)="focusSection('children')"
        >
          <pw-icon name="home" />
          <span>Home</span>
        </a>
        <a class="pw-nav-item" data-tooltip="Fees" href="#family-fees" (click)="focusSection('fees', $event)">
          <pw-icon name="card" />
          <span>Fees</span>
        </a>
        <a class="pw-nav-item" data-tooltip="Exams" href="#family-exams" (click)="focusSection('exams', $event)">
          <pw-icon name="book" />
          <span>Exams</span>
        </a>
        <a
          class="pw-nav-item"
          data-tooltip="Attendance"
          href="#family-attendance"
          (click)="focusSection('attendance', $event)"
        >
          <pw-icon name="people" />
          <span>Attendance</span>
        </a>
        <a
          class="pw-nav-item"
          data-tooltip="Notices"
          href="#family-notices"
          (click)="focusSection('notices', $event)"
        >
          <pw-icon name="bell" />
          <span>Notices</span>
        </a>
      </nav>
      <div pwTopbar class="pw-topbar-account">
        <span class="pw-topbar-avatar" aria-hidden="true">{{ initials }}</span>
        <div class="pw-topbar-meta">
          <strong>{{ auth.user()?.displayName || 'Signed in' }}</strong>
          <span>{{ auth.tenantHost() }}</span>
        </div>
        <button type="button" class="pw-topbar-action" (click)="logout()" aria-label="Sign out" title="Sign out">
          <pw-icon name="lock" />
        </button>
      </div>

      <div class="pw-page">
      <pw-page-header
        [crumbs]="[{ label: 'Home' }]"
        [title]="greeting"
        [subtitle]="'Verified children, fees, attendance, exam results, and school notices. · ' + todayLabel"
      />

      @if (!loading()) {
        <section class="pw-metrics" aria-label="Family summary">
          <article class="pw-metric" data-tone="green">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="people" /></span>
            <span class="pw-metric-label">Children</span>
            <strong class="pw-metric-value">{{ children().length }}</strong>
            <span class="pw-metric-hint">Verified on this account</span>
          </article>
          <article class="pw-metric" data-tone="mint">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="card" /></span>
            <span class="pw-metric-label">Open fees</span>
            <strong class="pw-metric-value">{{ selected() ? outstandingCount() : '—' }}</strong>
            <span class="pw-metric-hint">
              @if (selected()) {
                Unpaid invoices for {{ selected()!.firstName }}
              } @else {
                Select a child to view fees
              }
            </span>
          </article>
          <article class="pw-metric" data-tone="blue">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="chart" /></span>
            <span class="pw-metric-label">Attendance</span>
            <strong class="pw-metric-value">{{ selected() && attendance().length ? familyAttendanceRate() + '%' : '—' }}</strong>
            <span class="pw-metric-hint">
              @if (selected() && attendance().length) {
                {{ attendance().length }} events recorded
              } @else {
                Presence for selected child
              }
            </span>
          </article>
        </section>
      }

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }
      @if (paymentNotice()) {
        <p class="pw-banner" role="status">{{ paymentNotice() }}</p>
      }

      <div class="pw-workspace">
        <section class="pw-group pw-glass" [attr.aria-busy]="loading()">
          <header class="pw-group-head">
            <h2>Children</h2>
            @if (!loading()) {
              <p>{{ children().length }}</p>
            }
          </header>
          @if (loading()) {
            <pw-skeleton preset="list" [rows]="4" />
          } @else {
            <div class="pw-table-wrap">
              <table class="pw-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Admission</th>
                    <th>Relationship</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  @for (child of children(); track child.studentId) {
                    <tr
                      class="is-clickable"
                      [class.is-selected]="selected()?.studentId === child.studentId"
                      (click)="selectChild(child)"
                    >
                      <td>
                        <div class="pw-cell-stack">
                          <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                        </div>
                      </td>
                      <td>{{ child.admissionNumber }}</td>
                      <td>{{ child.relationship }}</td>
                      <td>
                        <span class="pw-pill" [attr.data-tone]="child.status === 'active' ? 'positive' : null">
                          {{ child.status }}
                        </span>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="4" class="pw-table-empty">
                        No verified children yet. Ask the school to grant family access.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        <div class="pw-page-stack">
          @if (selected(); as child) {
            <section class="pw-profile-strip" aria-label="Selected child">
              <div class="pw-detail-avatar" aria-hidden="true">
                {{ (child.firstName[0] || '') + (child.lastName[0] || '') }}
              </div>
              <div class="pw-profile-meta">
                <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                <span>Adm. No: {{ child.admissionNumber }} · {{ child.relationship }}</span>
              </div>
              <div class="pw-profile-side">
                <span class="pw-pill" [attr.data-tone]="child.status === 'active' ? 'positive' : null">
                  {{ child.status }}
                </span>
              </div>
            </section>

            <section class="pw-group pw-glass" id="family-fees">
              <header class="pw-group-head">
                <h2>Fees</h2>
                <p>{{ outstandingCount() }} open</p>
              </header>
              <div class="pw-table-wrap">
                <table class="pw-table">
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Amount</th>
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
                        <td>{{ formatMoney(fee.amountMinor, fee.currency) }}</td>
                        <td>{{ formatDate(fee.issuedOn, false) }}</td>
                        <td>
                          <span class="pw-pill" [attr.data-tone]="fee.status === 'paid' ? 'positive' : null">
                            {{ statusLabel(fee.status) }}
                          </span>
                        </td>
                        <td>
                          @if (fee.status !== 'paid' && fee.status !== 'void') {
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
                      <tr><td colspan="5" class="pw-table-empty">No fee invoices.</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>

            <section class="pw-group pw-glass" id="family-exams">
              <header class="pw-group-head">
                <h2>Exam results</h2>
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
                        <td>{{ exam.scoreMarks }} / {{ exam.totalMarks }} ({{ percent(exam.scoreMarks, exam.totalMarks) }}%)</td>
                        <td>{{ formatDate(exam.gradedAt) }}</td>
                        <td>
                          <span class="pw-pill" [attr.data-tone]="exam.locked ? 'positive' : 'warning'">
                            {{ exam.locked ? 'locked' : 'provisional' }}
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

            <section class="pw-group pw-glass" id="family-attendance">
              <header class="pw-group-head">
                <h2>Attendance</h2>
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
                          {{ event.withinGeofence == null ? 'n/a' : event.withinGeofence ? 'inside' : 'outside' }}
                        </td>
                      </tr>
                    } @empty {
                      <tr><td colspan="3" class="pw-table-empty">No attendance events.</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          } @else {
            <section class="pw-group pw-glass">
              <div class="pw-result-empty">
                <strong>Select a child</strong>
                <p>Fees, exams, and attendance open here once a child is selected.</p>
              </div>
            </section>
          }

          <section class="pw-group pw-glass" id="family-notices">
            <header class="pw-group-head">
              <h2>Notices</h2>
              <p>{{ notices().length }}</p>
            </header>
            <div class="pw-table-wrap">
              <table class="pw-table">
                <thead>
                  <tr>
                    <th>Notice</th>
                    <th>Published</th>
                  </tr>
                </thead>
                <tbody>
                  @for (notice of notices(); track notice.id) {
                    <tr>
                      <td>
                        <div class="pw-cell-stack">
                          <strong>{{ notice.title }}</strong>
                          <span>{{ notice.bodyText }}</span>
                        </div>
                      </td>
                      <td>{{ formatDate(notice.publishedAt) }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="2" class="pw-table-empty">No notices yet.</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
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
  readonly auth = inject(AuthService);

  readonly children = signal<FamilyChild[]>([]);
  readonly notices = signal<Notice[]>([]);
  readonly selected = signal<FamilyChild | null>(null);
  readonly fees = signal<FeeInvoice[]>([]);
  readonly exams = signal<ExamResult[]>([]);
  readonly attendance = signal<AttendanceEvent[]>([]);
  readonly error = signal('');
  readonly paymentNotice = signal('');
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly todayLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  get greeting() {
    const hour = new Date().getHours();
    const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const first = this.auth.user()?.displayName?.trim().split(/\s+/)[0];
    return first ? `${part}, ${first}` : 'Family';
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
    this.verifyReturnPayment();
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
        maximumFractionDigits: 2,
      }).format(amountMinor / 100);
    } catch {
      return `${(amountMinor / 100).toFixed(2)} ${code}`;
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

  focusSection(section: 'children' | 'fees' | 'exams' | 'attendance' | 'notices', event?: Event) {
    event?.preventDefault();
    const child = this.selected() || this.children()[0];
    if (child && section !== 'children' && section !== 'notices') {
      this.selectChild(child);
    }
    const id =
      section === 'children'
        ? null
        : section === 'fees'
          ? 'family-fees'
          : section === 'exams'
            ? 'family-exams'
            : section === 'attendance'
              ? 'family-attendance'
              : 'family-notices';
    if (!id) {
      return;
    }
    queueMicrotask(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  percent(score: number, total: number) {
    if (!total) {
      return 0;
    }
    return Math.round((score / total) * 100);
  }

  selectChild(child: FamilyChild) {
    this.selected.set(child);
    this.http.get<FeeInvoice[]>(`${API_BASE}/family/children/${child.studentId}/fees`).subscribe({
      next: (rows) => this.fees.set(rows),
      error: () => this.fees.set([]),
    });
    this.http.get<ExamResult[]>(`${API_BASE}/family/children/${child.studentId}/exams`).subscribe({
      next: (rows) => this.exams.set(rows),
      error: () => this.exams.set([]),
    });
    this.http
      .get<AttendanceEvent[]>(`${API_BASE}/family/children/${child.studentId}/attendance`)
      .subscribe({
        next: (rows) => this.attendance.set(rows),
        error: () => this.attendance.set([]),
      });
  }

  payFee(fee: FeeInvoice) {
    const email = this.auth.user()?.email;
    if (!email) {
      this.error.set('Missing family email for checkout');
      return;
    }
    this.busy.set(true);
    this.http
      .post<{ authorizationUrl: string; reference: string }>(`${API_BASE}/family/payments/fees/checkout`, {
        invoiceId: fee.id,
        payerEmail: email,
        callbackUrl: `${window.location.origin}${window.location.pathname}`,
      })
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          if (result.authorizationUrl) {
            window.location.href = result.authorizationUrl;
          } else {
            this.error.set('Checkout did not return a payment URL');
          }
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Checkout failed');
        },
      });
  }

  get initials() {
    const name = this.auth.user()?.displayName?.trim() || 'FA';
    const parts = name.split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase();
  }

  logout() {
    void this.auth.logout();
  }

  private verifyReturnPayment() {
    const params = this.route.snapshot.queryParamMap;
    const reference = params.get('reference') || params.get('trxref');
    if (!reference) {
      return;
    }
    this.busy.set(true);
    this.http.post(`${API_BASE}/family/payments/fees/verify`, { reference }).subscribe({
      next: () => {
        this.busy.set(false);
        this.paymentNotice.set(`Payment ${reference} verified successfully.`);
        const child = this.selected();
        if (child) {
          this.selectChild(child);
        }
        void this.router.navigate([], {
          queryParams: { reference: null, trxref: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Payment verification failed');
      },
    });
  }
}
