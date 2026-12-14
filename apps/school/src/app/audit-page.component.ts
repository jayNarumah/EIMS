import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { IconComponent, PageHeaderComponent, SkeletonComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';

interface AuditRow {
  id: string;
  actorId: string | null;
  scope: string | null;
  action: string;
  resource: string | null;
  correlationId: string | null;
  createdAt: string;
}

@Component({
  selector: 'pw-audit-page',
  standalone: true,
  imports: [PageHeaderComponent, DatePipe, SkeletonComponent, IconComponent],
  template: `
    <div class="pw-page">
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Audit' }
        ]"
        title="Audit log"
        subtitle="Recent tenant actions with redacted payloads."
      />
      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      @if (!loading()) {
        <section class="pw-metrics" aria-label="Audit summary">
          <article class="pw-metric" data-tone="green">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="lock" /></span>
            <span class="pw-metric-label">Recent Events</span>
            <strong class="pw-metric-value">{{ rows().length }}</strong>
            <span class="pw-metric-hint">Latest 80 entries</span>
          </article>
          <article class="pw-metric" data-tone="gold">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="chart" /></span>
            <span class="pw-metric-label">Distinct Actions</span>
            <strong class="pw-metric-value">{{ actionOptions().length }}</strong>
            <span class="pw-metric-hint">{{ scopeOptions().length }} scopes</span>
          </article>
          <article class="pw-metric" data-tone="blue">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="search" /></span>
            <span class="pw-metric-label">Matching Filters</span>
            <strong class="pw-metric-value">{{ filteredRows().length }}</strong>
            <span class="pw-metric-hint">Current search result</span>
          </article>
        </section>
      }

      <div class="pw-filters">
        <label class="pw-search pw-toolbar-grow">
          <pw-icon name="search" />
          <input
            type="search"
            [value]="query()"
            (input)="onQueryInput($any($event.target).value || '')"
            placeholder="Search by action, resource, or correlation id..."
            aria-label="Search audit log"
          />
        </label>
        <select class="pw-filter" [value]="actionFilter()" (change)="actionFilter.set($any($event.target).value); page.set(1)">
          <option value="all">All Actions</option>
          @for (action of actionOptions(); track action) {
            <option [value]="action">{{ action }}</option>
          }
        </select>
        <select class="pw-filter" [value]="scopeFilter()" (change)="scopeFilter.set($any($event.target).value); page.set(1)">
          <option value="all">All Scopes</option>
          @for (scope of scopeOptions(); track scope) {
            <option [value]="scope">{{ scopeLabel(scope) }}</option>
          }
        </select>
      </div>

      <section [attr.aria-busy]="loading()">
        @if (loading()) {
          <pw-skeleton preset="list" [rows]="6" />
        } @else {
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Action</th>
                  <th>Scope</th>
                  <th>Resource</th>
                </tr>
              </thead>
              <tbody>
                @for (row of pagedRows(); track row.id) {
                  <tr>
                    <td>{{ row.createdAt | date: 'medium' }}</td>
                    <td>{{ row.action }}</td>
                    <td><span class="pw-pill">{{ scopeLabel(row.scope) }}</span></td>
                    <td>{{ row.resource || '—' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No audit events match these filters.</td></tr>
                }
              </tbody>
            </table>
          </div>

          <div class="pw-pagination">
            <span>Showing {{ pageStart() }} – {{ pageEnd() }} of {{ filteredRows().length }} events</span>
            <div class="pw-pagination-controls">
              <button type="button" class="pw-page-btn" (click)="page.set(page() - 1)" [disabled]="page() <= 1">‹</button>
              @for (n of pageNumbers(); track n) {
                <button type="button" class="pw-page-btn" [class.is-active]="page() === n" (click)="page.set(n)">
                  {{ n }}
                </button>
              }
              <button type="button" class="pw-page-btn" (click)="page.set(page() + 1)" [disabled]="page() >= totalPages()">
                ›
              </button>
            </div>
          </div>
        }
      </section>
    </div>
  `,
})
export class AuditPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly rows = signal<AuditRow[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly query = signal('');
  readonly actionFilter = signal('all');
  readonly scopeFilter = signal('all');
  readonly page = signal(1);
  readonly pageSize = 15;

  readonly actionOptions = computed(() =>
    Array.from(new Set(this.rows().map((row) => row.action))).sort(),
  );

  readonly scopeOptions = computed(() =>
    Array.from(new Set(this.rows().map((row) => row.scope || 'tenant'))).sort(),
  );

  readonly filteredRows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const action = this.actionFilter();
    const scope = this.scopeFilter();
    return this.rows().filter((row) => {
      if (action !== 'all' && row.action !== action) {
        return false;
      }
      if (scope !== 'all' && (row.scope || 'tenant') !== scope) {
        return false;
      }
      if (!q) {
        return true;
      }
      return `${row.action} ${row.resource || ''} ${row.correlationId || ''}`.toLowerCase().includes(q);
    });
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredRows().length / this.pageSize)));

  readonly pagedRows = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.filteredRows().slice(start, start + this.pageSize);
  });

  readonly pageNumbers = computed(() => {
    const total = this.totalPages();
    const window = 5;
    let start = Math.max(1, this.page() - 2);
    const end = Math.min(total, start + window - 1);
    start = Math.max(1, end - window + 1);
    const pages: number[] = [];
    for (let i = start; i <= end; i += 1) {
      pages.push(i);
    }
    return pages;
  });

  pageStart() {
    return this.filteredRows().length ? (this.page() - 1) * this.pageSize + 1 : 0;
  }

  pageEnd() {
    return Math.min(this.page() * this.pageSize, this.filteredRows().length);
  }

  onQueryInput(value: string) {
    this.query.set(value);
    this.page.set(1);
  }

  scopeLabel(scope?: string | null) {
    const value = (scope || 'tenant').toLowerCase();
    if (value === 'tenant') {
      return 'School';
    }
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  ngOnInit() {
    this.loading.set(true);
    this.http.get<AuditRow[]>(`${API_BASE}/tenant/audit`, { params: { limit: '80' } }).subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message ?? 'Failed to load audit log');
      },
    });
  }
}
