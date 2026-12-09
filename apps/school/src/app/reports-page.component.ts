import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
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
  imports: [ReactiveFormsModule, PageHeaderComponent, DatePipe],
  template: `
    <pw-page-header
      brand="Reports"
      title="Institution reports"
      subtitle="Authorized filters, charts, drill-down, CSV export, and scheduled delivery against live tenant data."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <section class="pw-group pw-glass">
      <header class="pw-group-head">
        <h2>Catalog</h2>
      </header>
      <ul class="pw-list">
        @for (item of catalog(); track item.key) {
          <li class="pw-row">
            <div class="pw-row-copy">
              <strong>{{ item.title }}</strong>
              <span>{{ item.category }} · {{ item.description }}</span>
            </div>
            <button type="button" class="pw-button pw-button-secondary" (click)="selectReport(item)">
              Open
            </button>
          </li>
        } @empty {
          <li class="pw-row">
            <div class="pw-row-copy">
              <strong>No reports available</strong>
              <span>Check entitlements and permissions.</span>
            </div>
          </li>
        }
      </ul>
    </section>

    @if (selected(); as report) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>{{ report.title }}</h2>
        </header>
        <form class="pw-form" [formGroup]="filters" (ngSubmit)="run()">
          <label>
            Branch
            <select formControlName="branchId">
              <option value="">All accessible</option>
              @for (branch of branches(); track branch.id) {
                <option [value]="branch.id">{{ branch.name }}</option>
              }
            </select>
          </label>
          <label>
            From
            <input type="date" formControlName="from" />
          </label>
          <label>
            To
            <input type="date" formControlName="to" />
          </label>
          @if (report.supportsComparison) {
            <label>
              Compare from
              <input type="date" formControlName="compareFrom" />
            </label>
            <label>
              Compare to
              <input type="date" formControlName="compareTo" />
            </label>
          }
          <div class="pw-actions">
            <button type="submit" class="pw-button" [disabled]="loading()">Run</button>
            <button type="button" class="pw-button pw-button-secondary" (click)="exportCsv()" [disabled]="loading()">
              Export CSV
            </button>
          </div>
        </form>
      </section>
    }

    @if (result(); as data) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Result</h2>
          <p>
            Generated {{ data.generatedAt | date: 'medium' }} ·
            {{ data.validated.rowCount }} rows ·
            totals {{ data.validated.totalsMatchRows ? 'validated' : 'mismatch' }}
          </p>
        </header>
        <ul class="pw-list">
          @for (entry of totalEntries(data.totals); track entry.key) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ entry.key }}</strong>
                <span>{{ entry.value }}</span>
              </div>
            </li>
          }
        </ul>
        @if (data.comparison) {
          <ul class="pw-list">
            @for (entry of totalEntries(data.comparison.deltas); track entry.key) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>Δ {{ entry.key }}</strong>
                  <span>{{ entry.value }}</span>
                </div>
              </li>
            }
          </ul>
        }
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
        <ul class="pw-list">
          @for (row of data.rows; track $index) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ rowLabel(row) }}</strong>
                <span>{{ rowDetail(row) }}</span>
              </div>
              @if (selected()?.supportsDrilldown && drillKey(row)) {
                <button type="button" class="pw-button pw-button-secondary" (click)="drill(drillKey(row)!)">
                  Drill down
                </button>
              }
            </li>
          }
        </ul>
        @if (data.drilldown; as drilldown) {
          <header class="pw-group-head">
            <h3>Drill-down · {{ drilldown.key }}</h3>
          </header>
          <ul class="pw-list">
            @for (row of drilldown.rows; track $index) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>{{ rowLabel(row) }}</strong>
                  <span>{{ rowDetail(row) }}</span>
                </div>
              </li>
            }
          </ul>
        }
      </section>
    }

    @if (auth.hasPermission('reports.schedule.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Scheduled delivery</h2>
        </header>
        <form class="pw-form" [formGroup]="scheduleForm" (ngSubmit)="createSchedule()">
          <label>
            Report
            <select formControlName="reportKey">
              @for (item of catalog(); track item.key) {
                <option [value]="item.key">{{ item.title }}</option>
              }
            </select>
          </label>
          <label>
            Cron
            <input formControlName="cron" placeholder="0 7 * * 1" />
          </label>
          <label>
            Recipients (comma-separated)
            <input formControlName="recipients" placeholder="ops@school.local" />
          </label>
          <button type="submit" class="pw-button" [disabled]="scheduleForm.invalid || loading()">
            Schedule
          </button>
        </form>
        <ul class="pw-list">
          @for (item of schedules(); track item.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ item.reportKey }}</strong>
                <span>{{ item.cron }} · {{ item.recipients.join(', ') }} · next {{ item.nextRunAt || 'pending' }}</span>
              </div>
            </li>
          }
        </ul>
      </section>
    }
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
