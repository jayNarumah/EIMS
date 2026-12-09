import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { FrameComponent, IconComponent, PageHeaderComponent } from '@plentywise/ui';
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

@Component({
  selector: 'pw-home',
  standalone: true,
  imports: [FrameComponent, IconComponent, PageHeaderComponent, RouterLink, RouterLinkActive],
  template: `
    <pw-frame product="Plentywise" workspace="Family">
      <nav pwNav aria-label="Primary">
        <p class="pw-nav-label">Family</p>
        <a routerLink="/" routerLinkActive="is-active" [routerLinkActiveOptions]="{ exact: true }" class="pw-nav-item">
          <pw-icon name="home" />
          <span>Home</span>
        </a>
      </nav>
      <div pwFoot>
        <p>{{ auth.user()?.displayName }}</p>
        <p>{{ auth.tenantHost() }}</p>
        <button type="button" class="pw-button pw-button-secondary" (click)="logout()">Sign out</button>
      </div>

      <pw-page-header
        [brand]="todayLabel"
        title="Family"
        subtitle="Verified children, fees, attendance, and school notices."
      />

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Notices</h2>
          <p>{{ notices().length }}</p>
        </header>
        <ul class="pw-list">
          @for (notice of notices(); track notice.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ notice.title }}</strong>
                <span>{{ notice.bodyText }}</span>
                <span>{{ notice.publishedAt }}</span>
              </div>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No notices yet.</span></div></li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Children</h2>
          <p>{{ children().length }}</p>
        </header>
        <ul class="pw-list">
          @for (child of children(); track child.studentId) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                <span>{{ child.admissionNumber }} · {{ child.relationship }}</span>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="selectChild(child)">
                Details
              </button>
            </li>
          } @empty {
            <li class="pw-row">
              <div class="pw-row-copy">
                <span>No verified children yet. Ask the school to grant family access.</span>
              </div>
            </li>
          }
        </ul>
      </section>

      @if (selected()) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>{{ selected()!.firstName }} · Fees</h2>
          </header>
          <ul class="pw-list">
            @for (fee of fees(); track fee.id) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>{{ fee.invoiceNumber }}</strong>
                  <span>{{ fee.description }} · {{ fee.amountMinor }} · {{ fee.status }}</span>
                </div>
              </li>
            } @empty {
              <li class="pw-row"><div class="pw-row-copy"><span>No fee invoices.</span></div></li>
            }
          </ul>
        </section>

        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>{{ selected()!.firstName }} · Attendance</h2>
          </header>
          <ul class="pw-list">
            @for (event of attendance(); track event.id) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>{{ event.eventType }}</strong>
                  <span>{{ event.occurredAt }} · geofence {{ event.withinGeofence ?? 'n/a' }}</span>
                </div>
              </li>
            } @empty {
              <li class="pw-row"><div class="pw-row-copy"><span>No attendance events.</span></div></li>
            }
          </ul>
        </section>
      }
    </pw-frame>
  `,
})
export class HomeComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly auth = inject(AuthService);

  readonly children = signal<FamilyChild[]>([]);
  readonly notices = signal<Notice[]>([]);
  readonly selected = signal<FamilyChild | null>(null);
  readonly fees = signal<FeeInvoice[]>([]);
  readonly attendance = signal<AttendanceEvent[]>([]);
  readonly error = signal('');
  readonly todayLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  ngOnInit() {
    this.http.get<FamilyChild[]>(`${API_BASE}/family/children`).subscribe({
      next: (rows) => {
        this.children.set(rows);
        if (rows[0]) {
          this.selectChild(rows[0]);
        }
      },
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load children'),
    });
    this.http.get<Notice[]>(`${API_BASE}/family/notices`).subscribe({
      next: (rows) => this.notices.set(rows),
      error: () => this.notices.set([]),
    });
  }

  selectChild(child: FamilyChild) {
    this.selected.set(child);
    this.http.get<FeeInvoice[]>(`${API_BASE}/family/children/${child.studentId}/fees`).subscribe({
      next: (rows) => this.fees.set(rows),
      error: () => this.fees.set([]),
    });
    this.http
      .get<AttendanceEvent[]>(`${API_BASE}/family/children/${child.studentId}/attendance`)
      .subscribe({
        next: (rows) => this.attendance.set(rows),
        error: () => this.attendance.set([]),
      });
  }

  logout() {
    void this.auth.logout();
  }
}
