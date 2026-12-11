import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { IconComponent, ModalComponent, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface ReportCatalogItem {
  key: string;
  title: string;
  description: string;
  category: string;
  supportsComparison: boolean;
  supportsDrilldown: boolean;
  exportFormats: string[];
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
  comparison: {
    totals: Record<string, number>;
    deltas: Record<string, number>;
  } | null;
  rows: Array<Record<string, unknown>>;
  drilldown: { key: string; rows: Array<Record<string, unknown>> } | null;
  validated: { rowCount: number; totalsMatchRows: boolean };
}

interface BranchSummary {
  id: string;
  name: string;
}

interface ScheduleSummary {
  id: string;
  reportKey: string;
  cron: string;
  format: string;
  recipients: string[];
  nextRunAt: string | null;
  lastRunAt: string | null;
  active: boolean;
}

@Component({
  selector: 'pw-reports-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, DatePipe, IconComponent, ModalComponent],
  template: `
    <pw-page-header
      [crumbs]="reportCrumbs()"
      [title]="selected()?.title || 'Reports'"
      [subtitle]="
        selected()
          ? selected()!.description
          : 'Authorized filters, charts, drill-down, CSV export, and scheduled delivery against live tenant data.'
      "
      (crumbAction)="clearReport()"
    >
      @if (auth.hasPermission('reports.schedule.manage')) {
        <button type="button" class="pw-button pw-button-primary" (click)="openScheduleModal()">
          Schedule delivery
        </button>
      }
    </pw-page-header>

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <section class="pw-metrics" aria-label="Report summary">
      <article class="pw-metric" data-tone="green">
        <span class="pw-glyph" aria-hidden="true"><pw-icon name="chart" /></span>
        <span class="pw-metric-label">Available Reports</span>
        <strong class="pw-metric-value">{{ catalog().length }}</strong>
        <span class="pw-metric-hint">{{ categoryOptions().length }} categories</span>
      </article>
      <article class="pw-metric" data-tone="mint">
        <span class="pw-glyph" aria-hidden="true"><pw-icon name="search" /></span>
        <span class="pw-metric-label">Matching Filters</span>
        <strong class="pw-metric-value">{{ filteredCatalog().length }}</strong>
        <span class="pw-metric-hint">Current search result</span>
      </article>
      @if (auth.hasPermission('reports.schedule.manage')) {
        <article class="pw-metric" data-tone="gold">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="mail" /></span>
          <span class="pw-metric-label">Scheduled</span>
          <strong class="pw-metric-value">{{ schedules().length }}</strong>
          <span class="pw-metric-hint">Email deliveries</span>
        </article>
      }
    </section>

    <div class="pw-filters">
      <label class="pw-search pw-toolbar-grow">
        <pw-icon name="search" />
        <input
          type="search"
          [value]="query()"
          (input)="query.set($any($event.target).value || '')"
          placeholder="Search reports by title or description..."
          aria-label="Search reports"
        />
      </label>
      <select class="pw-filter" [value]="categoryFilter()" (change)="categoryFilter.set($any($event.target).value)">
        <option value="all">All Categories</option>
        @for (category of categoryOptions(); track category) {
          <option [value]="category">{{ category }}</option>
        }
      </select>
    </div>

    <div class="pw-table-wrap">
      <table class="pw-table">
        <thead>
          <tr>
            <th>Report</th>
            <th>Category</th>
            <th>Description</th>
            <th>Capabilities</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (item of filteredCatalog(); track item.key) {
            <tr [class.is-selected]="selected()?.key === item.key">
              <td>{{ item.title }}</td>
              <td><span class="pw-pill">{{ item.category }}</span></td>
              <td>{{ item.description }}</td>
              <td>
                {{ item.supportsComparison ? 'Comparison' : '' }}
                {{ item.supportsComparison && item.supportsDrilldown ? ' · ' : '' }}
                {{ item.supportsDrilldown ? 'Drill-down' : '' }}
                @if (!item.supportsComparison && !item.supportsDrilldown) {
                  <span class="pw-dash">—</span>
                }
              </td>
              <td>
                <div class="pw-cell-actions">
                  <button type="button" class="pw-button pw-button-secondary" (click)="selectReport(item)">
                    {{ selected()?.key === item.key ? 'Selected' : 'Open' }}
                  </button>
                </div>
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="5" class="pw-table-empty">
                {{ catalog().length ? 'No reports match these filters.' : 'No reports available. Check entitlements and permissions.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    @if (selected(); as report) {
      <section class="pw-panel pw-list-panels">
        <header class="pw-panel-head">
          <div>
            <h2>{{ report.title }}</h2>
            <p>{{ report.category }} · choose a period and run against live data</p>
          </div>
        </header>
        <form class="pw-filter-bar" [formGroup]="filters" (ngSubmit)="run()">
          <label class="pw-field">
            <span>Branch</span>
            <select formControlName="branchId">
              <option value="">All accessible</option>
              @for (branch of branches(); track branch.id) {
                <option [value]="branch.id">{{ branch.name }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>From</span>
            <input type="date" formControlName="from" />
          </label>
          <label class="pw-field">
            <span>To</span>
            <input type="date" formControlName="to" />
          </label>
          @if (report.supportsComparison) {
            <label class="pw-field">
              <span>Compare from</span>
              <input type="date" formControlName="compareFrom" />
            </label>
            <label class="pw-field">
              <span>Compare to</span>
              <input type="date" formControlName="compareTo" />
            </label>
          }
          <div class="pw-actions">
            <button type="submit" class="pw-button pw-button-primary" [disabled]="loading()">Run</button>
            <button type="button" class="pw-button pw-button-secondary" (click)="exportCsv()" [disabled]="loading()">
              Export CSV
            </button>
          </div>
        </form>
      </section>
    }

    @if (result(); as data) {
      <section class="pw-table-section pw-list-panels">
        <h2>Result</h2>
        <p>
          Generated {{ data.generatedAt | date: 'medium' }} ·
          {{ data.validated.rowCount }} rows ·
          totals {{ data.validated.totalsMatchRows ? 'validated' : 'mismatch' }}
        </p>

        @if (totalEntries(data.totals).length) {
          <div class="pw-metrics" aria-label="Report totals">
            @for (entry of totalEntries(data.totals); track entry.key) {
              <article class="pw-metric" data-tone="green">
                <span class="pw-metric-label">{{ humanize(entry.key) }}</span>
                <strong class="pw-metric-value">{{ entry.value }}</strong>
                @if (data.comparison; as comparison) {
                  <span class="pw-metric-hint">
                    Δ {{ comparison.deltas[entry.key] }} vs comparison
                  </span>
                }
              </article>
            }
          </div>
        }

        @if (data.series.length) {
          <div class="pw-panel">
            <header class="pw-panel-head"><h2>Series</h2></header>
            <div class="pw-chart" aria-label="Series chart">
              @for (point of data.series; track point.key) {
                <div class="pw-chart-row">
                  <span>{{ point.label }}</span>
                  <div class="pw-chart-track">
                    <div class="pw-chart-bar" [style.width.%]="barWidth(point.value, data.series)"></div>
                  </div>
                  <strong>{{ point.value }}</strong>
                </div>
              }
            </div>
          </div>
        }

        <div class="pw-table-wrap" style="margin-top: 16px">
          <table class="pw-table">
            <thead>
              <tr>
                @for (column of columnsFor(data.rows); track column) {
                  <th>{{ humanize(column) }}</th>
                }
                @if (selected()?.supportsDrilldown) {
                  <th></th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of data.rows; track $index) {
                <tr>
                  @for (column of columnsFor(data.rows); track column) {
                    <td>{{ cell(row, column) }}</td>
                  }
                  @if (selected()?.supportsDrilldown) {
                    <td>
                      @if (drillKey(row)) {
                        <div class="pw-cell-actions">
                          <button type="button" class="pw-button pw-button-secondary" (click)="drill(drillKey(row)!)">
                            Drill down
                          </button>
                        </div>
                      }
                    </td>
                  }
                </tr>
              } @empty {
                <tr><td [attr.colspan]="columnsFor(data.rows).length || 1" class="pw-table-empty">No rows for this period.</td></tr>
              }
            </tbody>
          </table>
        </div>

        @if (data.drilldown; as drilldown) {
          <h2 style="margin-top: 20px">Drill-down · {{ drilldown.key }}</h2>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  @for (column of columnsFor(drilldown.rows); track column) {
                    <th>{{ humanize(column) }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of drilldown.rows; track $index) {
                  <tr>
                    @for (column of columnsFor(drilldown.rows); track column) {
                      <td>{{ cell(row, column) }}</td>
                    }
                  </tr>
                } @empty {
                  <tr><td [attr.colspan]="columnsFor(drilldown.rows).length || 1" class="pw-table-empty">No drill-down rows.</td></tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    }

    @if (auth.hasPermission('reports.schedule.manage')) {
      <section class="pw-table-section pw-list-panels">
        <header class="pw-table-section-head">
          <div>
            <h2>Scheduled delivery</h2>
            <p>{{ schedules().length }} schedules</p>
          </div>
          <div class="pw-cell-actions">
            <button type="button" class="pw-button pw-button-secondary" (click)="openScheduleModal()">
              + Schedule
            </button>
          </div>
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead>
              <tr><th>Report</th><th>Cron</th><th>Recipients</th><th>Next run</th><th>Status</th></tr>
            </thead>
            <tbody>
              @for (item of schedules(); track item.id) {
                <tr>
                  <td>{{ item.reportKey }}</td>
                  <td>{{ item.cron }}</td>
                  <td>{{ item.recipients.join(', ') }}</td>
                  <td>{{ item.nextRunAt ? (item.nextRunAt | date: 'medium') : 'pending' }}</td>
                  <td>
                    <span class="pw-pill" [attr.data-tone]="item.active ? 'positive' : null">
                      {{ item.active ? 'active' : 'paused' }}
                    </span>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="pw-table-empty">No schedules yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    <pw-modal
      [open]="scheduleModal()"
      title="Schedule delivery"
      subtitle="Email a report on a cron schedule."
      (closed)="closeScheduleModal()"
    >
      <form class="pw-form" [formGroup]="scheduleForm" (ngSubmit)="createSchedule()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Report</span>
            <select formControlName="reportKey">
              @for (item of catalog(); track item.key) {
                <option [value]="item.key">{{ item.title }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Cron</span>
            <input formControlName="cron" placeholder="0 7 * * 1" />
          </label>
          <label class="pw-field">
            <span>Recipients (comma-separated)</span>
            <input formControlName="recipients" placeholder="ops@school.local" />
          </label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeScheduleModal()">Cancel</button>
          <button type="submit" class="pw-button pw-button-primary" [disabled]="scheduleForm.invalid || loading()">
            Schedule
          </button>
        </div>
      </form>
    </pw-modal>
  `,
  styles: [
    `
      .pw-chart {
        display: grid;
        gap: 0.65rem;
        margin: 1rem 0 1.25rem;
      }
      .pw-chart-row {
        display: grid;
        grid-template-columns: minmax(5rem, 8rem) 1fr auto;
        gap: 0.75rem;
        align-items: center;
      }
      .pw-chart-track {
        height: 0.65rem;
        background: color-mix(in oklab, CanvasText 12%, transparent);
        border-radius: 999px;
        overflow: hidden;
      }
      .pw-chart-bar {
        height: 100%;
        background: color-mix(in oklab, CanvasText 55%, transparent);
        border-radius: inherit;
        min-width: 0.25rem;
      }
      .pw-actions {
        display: flex;
        gap: 0.75rem;
        flex-wrap: wrap;
      }
    `,
  ],
})
export class ReportsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly catalog = signal<ReportCatalogItem[]>([]);
  readonly branches = signal<BranchSummary[]>([]);
  readonly schedules = signal<ScheduleSummary[]>([]);
  readonly selected = signal<ReportCatalogItem | null>(null);
  readonly result = signal<ReportResult | null>(null);
  readonly error = signal<string | null>(null);
  readonly loading = signal(false);
  readonly query = signal('');
  readonly categoryFilter = signal('all');

  readonly categoryOptions = computed(() =>
    Array.from(new Set(this.catalog().map((item) => item.category))).sort(),
  );

  readonly filteredCatalog = computed(() => {
    const q = this.query().trim().toLowerCase();
    const category = this.categoryFilter();
    return this.catalog().filter((item) => {
      if (category !== 'all' && item.category !== category) {
        return false;
      }
      return !q || `${item.title} ${item.description} ${item.category}`.toLowerCase().includes(q);
    });
  });

  readonly filters = this.fb.nonNullable.group({
    branchId: [''],
    from: [''],
    to: [''],
    compareFrom: [''],
    compareTo: [''],
  });

  readonly scheduleForm = this.fb.nonNullable.group({
    reportKey: ['', Validators.required],
    cron: ['0 7 * * 1', Validators.required],
    recipients: ['', Validators.required],
  });

  ngOnInit() {
    this.http.get<ReportCatalogItem[]>(`${API_BASE}/tenant/reports/catalog`).subscribe({
      next: (items) => {
        this.catalog.set(items);
        if (items[0] && !this.scheduleForm.value.reportKey) {
          this.scheduleForm.patchValue({ reportKey: items[0].key });
        }
      },
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load catalog'),
    });
    if (this.auth.hasPermission('organization.branches.view')) {
      this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
        next: (rows) => this.branches.set(rows),
      });
    }
    if (this.auth.hasPermission('reports.catalog.view')) {
      this.http.get<ScheduleSummary[]>(`${API_BASE}/tenant/reports/schedules`).subscribe({
        next: (rows) => this.schedules.set(rows),
      });
    }
  }

  reportCrumbs() {
    const report = this.selected();
    if (report) {
      return [
        { label: 'Home', link: '/' as const },
        { label: 'Reports', action: 'catalog' },
        { label: report.title },
      ];
    }
    return [
      { label: 'Home', link: '/' as const },
      { label: 'Reports' },
    ];
  }

  clearReport() {
    this.selected.set(null);
    this.result.set(null);
  }

  selectReport(item: ReportCatalogItem) {
    this.selected.set(item);
    this.result.set(null);
    this.error.set(null);
  }

  run(drilldownKey?: string) {
    const item = this.selected();
    if (!item) {
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.http.get<ReportResult>(`${API_BASE}/tenant/reports/${item.key}`, { params: this.queryParams(drilldownKey) }).subscribe({
      next: (result) => {
        this.result.set(result);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Report failed');
        this.loading.set(false);
      },
    });
  }

  exportCsv() {
    const item = this.selected();
    if (!item) {
      return;
    }
    this.loading.set(true);
    this.http
      .get(`${API_BASE}/tenant/reports/${item.key}`, {
        params: this.queryParams(undefined, 'csv'),
        responseType: 'blob',
      })
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = `${item.key}.csv`;
          anchor.click();
          URL.revokeObjectURL(url);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Export failed');
          this.loading.set(false);
        },
      });
  }

  drill(key: string) {
    this.run(key);
  }

  readonly scheduleModal = signal(false);

  openScheduleModal() {
    this.error.set('');
    this.scheduleModal.set(true);
  }

  closeScheduleModal() {
    this.scheduleModal.set(false);
  }

  createSchedule() {
    if (this.scheduleForm.invalid) {
      return;
    }
    const value = this.scheduleForm.getRawValue();
    this.loading.set(true);
    this.http
      .post<ScheduleSummary>(`${API_BASE}/tenant/reports/schedules`, {
        reportKey: value.reportKey,
        cron: value.cron,
        format: 'csv',
        recipients: value.recipients
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean),
        timezone: 'Africa/Lagos',
      })
      .subscribe({
        next: (created) => {
          this.schedules.update((rows) => [created, ...rows]);
          this.loading.set(false);
          this.closeScheduleModal();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Schedule failed');
          this.loading.set(false);
        },
      });
  }

  totalEntries(totals: Record<string, number>) {
    return Object.entries(totals).map(([key, value]) => ({ key, value }));
  }

  barWidth(value: number, series: ReportSeriesPoint[]) {
    const max = Math.max(...series.map((point) => point.value), 1);
    return Math.max((value / max) * 100, value > 0 ? 4 : 0);
  }

  humanize(key: string) {
    return key
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .replace(/^./, (char) => char.toUpperCase());
  }

  columnsFor(rows: Array<Record<string, unknown>>): string[] {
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

  cell(row: Record<string, unknown>, column: string): string {
    const value = row[column];
    if (value === null || value === undefined || value === '') {
      return '—';
    }
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }

  rowLabel(row: Record<string, unknown>) {
    return String(
      row['branchName'] ??
        row['name'] ??
        row['status'] ??
        row['metric'] ??
        row['code'] ??
        row['sku'] ??
        row['eventType'] ??
        Object.values(row)[0] ??
        'Row',
    );
  }

  rowDetail(row: Record<string, unknown>) {
    return Object.entries(row)
      .filter(([key]) => !['branchName', 'name'].includes(key))
      .map(([key, value]) => `${key}: ${value}`)
      .join(' · ');
  }

  drillKey(row: Record<string, unknown>) {
    const key = row['branchId'] ?? row['key'] ?? row['code'] ?? row['sku'];
    return key == null ? null : String(key);
  }

  private queryParams(drilldownKey?: string, format: 'json' | 'csv' = 'json') {
    const value = this.filters.getRawValue();
    let params = new HttpParams().set('format', format);
    if (value.branchId) {
      params = params.set('branchId', value.branchId);
    }
    if (value.from) {
      params = params.set('from', value.from);
    }
    if (value.to) {
      params = params.set('to', value.to);
    }
    if (value.compareFrom) {
      params = params.set('compareFrom', value.compareFrom);
    }
    if (value.compareTo) {
      params = params.set('compareTo', value.compareTo);
    }
    if (drilldownKey) {
      params = params.set('drilldownKey', drilldownKey);
    }
    return params;
  }
}
