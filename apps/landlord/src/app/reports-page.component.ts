import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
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
  imports: [ReactiveFormsModule, PageHeaderComponent, DatePipe],
  template: `
    <pw-page-header
      brand="Analytics"
      title="Platform reports"
      subtitle="Landlord tenancy health plus privacy-preserving government and NGO oversight aggregates."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <section class="pw-group pw-glass">
      <header class="pw-group-head">
        <h2>Landlord</h2>
      </header>
      <ul class="pw-list">
        @for (item of landlordCatalog(); track item.key) {
          <li class="pw-row">
            <div class="pw-row-copy">
              <strong>{{ item.title }}</strong>
              <span>{{ item.description }}</span>
            </div>
            <button type="button" class="pw-button pw-button-secondary" (click)="run(item, 'landlord')">
              Run
            </button>
          </li>
        }
      </ul>
    </section>

    @if (auth.hasPermission('oversight.reports.view')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Government oversight</h2>
        </header>
        <ul class="pw-list">
          @for (item of governmentCatalog(); track item.key) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ item.title }}</strong>
                <span>{{ item.description }}</span>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="run(item, 'government')">
                Run
              </button>
            </li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>NGO programmes</h2>
        </header>
        <ul class="pw-list">
          @for (item of ngoCatalog(); track item.key) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ item.title }}</strong>
                <span>{{ item.description }}</span>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="run(item, 'ngo')">
                Run
              </button>
            </li>
          }
        </ul>
      </section>
    }

    <section class="pw-group pw-glass">
      <header class="pw-group-head">
        <h2>Filters</h2>
      </header>
      <form class="pw-form" [formGroup]="filters">
        <label>
          From
          <input type="date" formControlName="from" />
        </label>
        <label>
          To
          <input type="date" formControlName="to" />
        </label>
      </form>
    </section>

    @if (result(); as data) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>{{ data.title }}</h2>
          <p>
            {{ data.generatedAt | date: 'medium' }} ·
            {{ data.validated.rowCount }} rows ·
            {{ data.validated.totalsMatchRows ? 'validated' : 'mismatch' }}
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
        <div class="pw-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="exportCsv()">Export CSV</button>
        </div>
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
  readonly activeAudience = signal<'landlord' | 'government' | 'ngo'>('landlord');
  readonly activeKey = signal<string | null>(null);

  readonly filters = this.fb.nonNullable.group({
    from: [''],
    to: [''],
  });

  ngOnInit() {
    this.http.get<ReportCatalogItem[]>(`${API_BASE}/platform/reports/catalog`).subscribe({
      next: (items) => this.landlordCatalog.set(items),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load landlord catalog'),
    });
    if (this.auth.hasPermission('oversight.reports.view')) {
      this.http
        .get<ReportCatalogItem[]>(`${API_BASE}/platform/reports/oversight/government/catalog`)
        .subscribe({ next: (items) => this.governmentCatalog.set(items) });
      this.http
        .get<ReportCatalogItem[]>(`${API_BASE}/platform/reports/oversight/ngo/catalog`)
        .subscribe({ next: (items) => this.ngoCatalog.set(items) });
    }
  }

  run(item: ReportCatalogItem, audience: 'landlord' | 'government' | 'ngo') {
    this.activeAudience.set(audience);
    this.activeKey.set(item.key);
    this.error.set(null);
    this.http.get<ReportResult>(this.url(item.key, audience), { params: this.queryParams() }).subscribe({
      next: (result) => this.result.set(result),
      error: (err) => this.error.set(err?.error?.message ?? 'Report failed'),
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
