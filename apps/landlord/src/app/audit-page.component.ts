import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';

interface AuditRow {
  id: string;
  actorId: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  createdAt: string;
}

@Component({
  selector: 'pw-audit-page',
  standalone: true,
  imports: [PageHeaderComponent, DatePipe],
  template: `
    <pw-page-header
      brand="Audit"
      title="Platform audit log"
      subtitle="Recent control-plane actions with redacted payloads."
    />
    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }
    <section class="pw-group pw-glass">
      <ul class="pw-list">
        @for (row of rows(); track row.id) {
          <li class="pw-row">
            <div class="pw-row-copy">
              <strong>{{ row.action }}</strong>
              <span>
                {{ row.createdAt | date: 'medium' }} ·
                {{ row.resourceType || 'n/a' }}
                {{ row.resourceId || '' }}
              </span>
            </div>
          </li>
        } @empty {
          <li class="pw-row">
            <div class="pw-row-copy"><strong>No audit events</strong></div>
          </li>
        }
      </ul>
    </section>
  `,
})
export class AuditPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly rows = signal<AuditRow[]>([]);
  readonly error = signal<string | null>(null);

  ngOnInit() {
    this.http.get<AuditRow[]>(`${API_BASE}/platform/audit`).subscribe({
      next: (rows) => this.rows.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load audit log'),
    });
  }
}
