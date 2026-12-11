import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { IconComponent, PageHeaderComponent, SkeletonComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface ReportCatalogItem {
  key: string;
  title: string;
  description: string;
  category: string;
  audience: string;
}

interface ReportSeriesPoint {
  key: string;
  label: string;
  value: number;
}

interface ReportResult {
  key: string;
  title: string;
  generatedAt: string;
  totals: Record<string, number>;
  series: ReportSeriesPoint[];
  rows: Array<Record<string, unknown>>;
  validated: { rowCount: number; totalsMatchRows: boolean };
}

@Component({
  selector: 'pw-reports-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, DatePipe, SkeletonComponent, IconComponent],
  template: `
    <div class="pw-page">
      <pw-page-header
        [crumbs]="[{ label: 'Home', link: '/' }, { label: 'Reports' }]"
        title="Platform reports"
        subtitle="School platform health plus privacy-preserving government and NGO aggregates."
      >
        <form class="pw-filter-inline" [formGroup]="filters" aria-label="Report period">
          <label class="pw-field">
            <span>From</span>
            <input type="date" formControlName="from" />
          </label>
          <label class="pw-field">
            <span>To</span>
            <input type="date" formControlName="to" />
          </label>
        </form>
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <div class="pw-filters">
        <label class="pw-search pw-toolbar-grow">
          <pw-icon name="search" />
          <input
            type="search"
            placeholder="Search reports by title, category, or description..."
            [value]="query()"
            (input)="query.set($any($event.target).value || '')"
            aria-label="Search report catalog"
          />
        </label>
        <select class="pw-filter" [value]="audienceFilter()" (change)="audienceFilter.set($any($event.target).value)" aria-label="Filter by audience">
          <option value="all">All Audiences</option>
          <option value="landlord">Platform</option>
          @if (auth.canOpenGovernment()) {
            <option value="government">Government</option>
          }
          @if (auth.canOpenNgo()) {
            <option value="ngo">NGO</option>
          }
        </select>
      </div>

      <section [attr.aria-busy]="loadingCatalog()">
        @if (loadingCatalog()) {
          <pw-skeleton preset="list" [rows]="4" />
        } @else {
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr><th>Report</th><th>Category</th><th>Audience</th><th></th></tr>
              </thead>
              <tbody>
                @for (entry of filteredCatalog(); track entry.audience + entry.item.key) {
                  <tr [class.is-selected]="activeAudience() === entry.audience && activeKey() === entry.item.key">
                    <td>
                      <div class="pw-cell-stack">
                        <strong>{{ entry.item.title }}</strong>
                        <span>{{ entry.item.description }}</span>
                      </div>
                    </td>
                    <td>{{ entry.item.category }}</td>
                    <td><span class="pw-pill">{{ audienceLabel(entry.audience) }}</span></td>
                    <td>
                      <div class="pw-cell-actions">
                        <button type="button" class="pw-button pw-button-secondary row-action" (click)="run(entry.item, entry.audience)">
                          Run
                        </button>
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="4" class="pw-table-empty">
                      {{ catalogSize() ? 'No reports match these filters.' : 'No reports are available for your access.' }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="pw-pagination">
            <span>Showing {{ filteredCatalog().length }} of {{ catalogSize() }} reports</span>
          </div>
        }
      </section>

      <section class="pw-table-section result-section" id="report-result" aria-live="polite" [attr.aria-busy]="busy()">
        @if (busy()) {
          <h2>Loading report</h2>
          <pw-skeleton preset="report" [rows]="5" />
        } @else {
         @if (result(); as data) {
          <div class="pw-table-section-head">
            <div>
              <h2>{{ data.title }}</h2>
              <p>
                {{ data.generatedAt | date: 'medium' }} ·
                {{ data.validated.rowCount }} rows ·
                {{ data.validated.totalsMatchRows ? 'validated' : 'mismatch' }}
              </p>
            </div>
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="exportCsv()">Export CSV</button>
            </div>
          </div>

          @if (totalEntries(data.totals).length) {
            <div class="pw-totals">
              @for (entry of totalEntries(data.totals); track entry.key) {
                <div class="pw-total">
                  <span>{{ entry.key }}</span>
                  <strong>{{ entry.value }}</strong>
                </div>
              }
            </div>
          }

          @if (data.series.length) {
            <div class="pw-table-wrap series-wrap">
              <table class="pw-table">
                <thead><tr><th>Series</th><th>Share</th><th>Value</th></tr></thead>
                <tbody>
                  @for (point of data.series; track point.key) {
                    <tr>
                      <td>{{ point.label }}</td>
                      <td class="series-bar-cell">
                        <div class="pw-chart-track">
                          <div class="pw-chart-bar" [style.width.%]="barWidth(point.value, data.series)"></div>
                        </div>
                      </td>
                      <td>{{ point.value }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }

          @if (rowColumns(data.rows).length) {
            <div class="pw-table-wrap series-wrap">
              <table class="pw-table">
                <thead>
                  <tr>
                    @for (column of rowColumns(data.rows); track column) {
                      <th>{{ column }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (row of data.rows; track $index) {
                    <tr>
                      @for (column of rowColumns(data.rows); track column) {
                        <td>{{ cell(row[column]) }}</td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        } @else {
          <div class="pw-result-empty">
            <strong>Choose a report</strong>
            <p>Run a report from the catalog to see totals, series, and rows here.</p>
          </div>
        }
        }
      </section>
    </div>
  `,
  styles: [
    `
      .row-action {
        height: 30px;
        margin-top: 0;
        padding: 0 10px;
        font-size: 12px;
      }
      .result-section {
        margin-top: 24px;
      }
      .series-wrap {
        margin-top: 12px;
      }
      .series-bar-cell {
        width: 45%;
      }
    `,
  ],
})
export class ReportsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly landlordCatalog = signal<ReportCatalogItem[]>([]);
  readonly governmentCatalog = signal<ReportCatalogItem[]>([]);
  readonly ngoCatalog = signal<ReportCatalogItem[]>([]);
  readonly result = signal<ReportResult | null>(null);
  readonly error = signal<string | null>(null);
  readonly loadingCatalog = signal(true);
  readonly busy = signal(false);
  readonly activeAudience = signal<'landlord' | 'government' | 'ngo'>('landlord');
  readonly activeKey = signal<string | null>(null);

  readonly query = signal('');
  readonly audienceFilter = signal<'all' | 'landlord' | 'government' | 'ngo'>('all');

  private readonly catalogEntries = computed(() => [
    ...this.landlordCatalog().map((item) => ({ audience: 'landlord' as const, item })),
    ...this.governmentCatalog().map((item) => ({ audience: 'government' as const, item })),
    ...this.ngoCatalog().map((item) => ({ audience: 'ngo' as const, item })),
  ]);

  readonly catalogSize = computed(() => this.catalogEntries().length);

  readonly filteredCatalog = computed(() => {
    const q = this.query().trim().toLowerCase();
    const audience = this.audienceFilter();
    return this.catalogEntries().filter((entry) => {
      if (audience !== 'all' && entry.audience !== audience) {
        return false;
      }
      if (!q) {
        return true;
      }
      return `${entry.item.title} ${entry.item.category} ${entry.item.description}`.toLowerCase().includes(q);
    });
  });

  readonly filters = this.fb.nonNullable.group({
    from: [''],
    to: [''],
  });

  ngOnInit() {
    this.loadingCatalog.set(true);
    this.http.get<ReportCatalogItem[]>(`${API_BASE}/platform/reports/catalog`).subscribe({
      next: (items) => {
        this.landlordCatalog.set(items);
        this.loadingCatalog.set(false);
      },
      error: (err) => {
        this.loadingCatalog.set(false);
        this.error.set(err?.error?.message ?? 'Failed to load landlord catalog');
      },
    });
    if (this.auth.canOpenGovernment()) {
      this.http
        .get<ReportCatalogItem[]>(`${API_BASE}/platform/reports/oversight/government/catalog`)
        .subscribe({ next: (items) => this.governmentCatalog.set(items) });
    }
    if (this.auth.canOpenNgo()) {
      this.http
        .get<ReportCatalogItem[]>(`${API_BASE}/platform/reports/oversight/ngo/catalog`)
        .subscribe({ next: (items) => this.ngoCatalog.set(items) });
    }
  }

  run(item: ReportCatalogItem, audience: 'landlord' | 'government' | 'ngo') {
    this.activeAudience.set(audience);
    this.activeKey.set(item.key);
    this.error.set(null);
    this.result.set(null);
    this.busy.set(true);
    this.http.get<ReportResult>(this.url(item.key, audience), { params: this.queryParams() }).subscribe({
      next: (result) => {
        this.busy.set(false);
        this.result.set(result);
        setTimeout(() => document.getElementById('report-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Report failed');
      },
    });
  }

  exportCsv() {
    const key = this.activeKey();
    if (!key) {
      return;
    }
    this.http
      .get(this.url(key, this.activeAudience()), {
        params: this.queryParams('csv'),
        responseType: 'blob',
      })
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = `${key}.csv`;
          anchor.click();
          URL.revokeObjectURL(url);
        },
        error: (err) => this.error.set(err?.error?.message ?? 'Export failed'),
      });
  }

  audienceLabel(audience: 'landlord' | 'government' | 'ngo') {
    return audience === 'landlord' ? 'Platform' : audience === 'government' ? 'Government' : 'NGO';
  }

  rowColumns(rows: Array<Record<string, unknown>>) {
    const columns: string[] = [];
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        if (!columns.includes(key)) {
          columns.push(key);
        }
      }
    }
    return columns;
  }

  cell(value: unknown) {
    if (value === null || value === undefined || value === '') {
      return '—';
    }
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }

  totalEntries(totals: Record<string, number>) {
    return Object.entries(totals).map(([key, value]) => ({ key, value }));
  }

  barWidth(value: number, series: ReportSeriesPoint[]) {
    const max = Math.max(...series.map((point) => point.value), 1);
    return Math.max((value / max) * 100, value > 0 ? 4 : 0);
  }

  private url(key: string, audience: 'landlord' | 'government' | 'ngo') {
    if (audience === 'landlord') {
      return `${API_BASE}/platform/reports/${key}`;
    }
    return `${API_BASE}/platform/reports/oversight/${audience}/${key}`;
  }

  private queryParams(format: 'json' | 'csv' = 'json') {
    const value = this.filters.getRawValue();
    let params = new HttpParams().set('format', format);
    if (value.from) {
      params = params.set('from', value.from);
    }
    if (value.to) {
      params = params.set('to', value.to);
    }
    return params;
  }
}
