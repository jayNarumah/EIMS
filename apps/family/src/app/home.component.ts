import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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

@Component({
  selector: 'pw-home',
  standalone: true,
  imports: [
    FrameComponent,
    IconComponent,
    PageHeaderComponent,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  template: `
    <pw-frame product="Plentywise" workspace="Family">
      <nav pwNav aria-label="Primary">
        <p class="pw-nav-label">Family</p>
        <a routerLink="/" routerLinkActive="is-active" [routerLinkActiveOptions]="{ exact: true }" class="pw-nav-item">
          <pw-icon name="home" />
          <span>Home</span>
        </a>
        <a routerLink="/" routerLinkActive="is-active" class="pw-nav-item">
          <pw-icon name="people" />
          <span>Children</span>
        </a>
      </nav>
      <div pwFoot>
        <p>{{ auth.user()?.displayName }}</p>
        <p>{{ auth.tenantHost() }}</p>
        <button type="button" class="pw-button pw-button-secondary" (click)="logout()">Sign out</button>
      </div>

      <pw-page-header
        [brand]="todayLabel"
        title="Children"
        subtitle="Only students with a verified family relationship are listed."
      />

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Verified children</h2>
          <p>{{ children().length }}</p>
        </header>
        <ul class="pw-list">
          @for (child of children(); track child.studentId) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ child.firstName }} {{ child.lastName }}</strong>
                <span>{{ child.admissionNumber }} · {{ child.relationship }}</span>
              </div>
              <span class="pw-pill">{{ child.status }}</span>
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
      <router-outlet />
    </pw-frame>
  `,
})
export class HomeComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly auth = inject(AuthService);

  readonly children = signal<FamilyChild[]>([]);
  readonly error = signal('');
  readonly todayLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  ngOnInit() {
    this.http.get<FamilyChild[]>(`${API_BASE}/family/children`).subscribe({
      next: (rows) => this.children.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load children'),
    });
  }

  logout() {
    void this.auth.logout();
  }
}
