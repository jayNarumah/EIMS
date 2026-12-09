import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { FrameComponent, IconComponent, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface ReportCatalogItem {
  key: string;
  title: string;
  description: string;
  category: string;
  audience: string;
}

interface OversightOrg {
  id: string;
  code: string;
  name: string;
  jurisdictionCode: string | null;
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
  selector: 'pw-home',
  standalone: true,
  imports: [ReactiveFormsModule, FrameComponent, IconComponent, PageHeaderComponent, DatePipe],
  template: `
    <pw-frame product="Plentywise" workspace="Government">
      <nav pwNav aria-label="Primary">
        <p class="pw-nav-label">Oversight</p>
        <a href="/" class="pw-nav-item is-active">
          <pw-icon name="search" />
          <span>Reports</span>
        </a>
      </nav>
      <div pwFoot>
        <p>{{ auth.user()?.displayName }}</p>
        <button type="button" class="pw-button pw-button-secondary" (click)="logout()">Sign out</button>
      </div>

      <pw-page-header
        brand="Government"
        title="Oversight reports"
        subtitle="Privacy-preserving aggregate analytics for your jurisdiction."
      />

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Bound organisations</h2>
          <p>{{ orgs().length }}</p>
        </header>
        <ul class="pw-list">
          @for (org of orgs(); track org.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ org.name }}</strong>
                <span>{{ org.code }} · {{ org.jurisdictionCode || '—' }}</span>
              </div>
            </li>
          } @empty {
            <li class="pw-row">
              <div class="pw-row-copy">
                <span>No oversight organisation membership for this account.</span>
              </div>
            </li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Report catalog</h2>
        </header>
        <ul class="pw-list">
          @for (item of catalog(); track item.key) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ item.title }}</strong>
                <span>{{ item.description }}</span>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="run(item)">Run</button>
            </li>
          } @empty {
            <li class="pw-row">
              <div class="pw-row-copy">
                <span>No reports available for your account.</span>
              </div>
            </li>
          }
        </ul>
      </section>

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
        </section>
      }
    </pw-frame>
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
    `,
  ],
})
export class HomeComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly catalog = signal<ReportCatalogItem[]>([]);
  readonly orgs = signal<OversightOrg[]>([]);
  readonly result = signal<ReportResult | null>(null);
  readonly error = signal<string | null>(null);
  readonly activeKey = signal<string | null>(null);

  readonly filters = this.fb.nonNullable.group({
    from: [''],
    to: [''],
  });

  ngOnInit() {
    this.http
      .get<Array<OversightOrg & { orgType?: string }>>(`${API_BASE}/platform/oversight/me/organisations`)
      .subscribe({
        next: (rows) =>
          this.orgs.set(rows.filter((row) => !row.orgType || row.orgType === 'government')),
        error: () => this.orgs.set([]),
      });
    this.http
      .get<ReportCatalogItem[]>(`${API_BASE}/platform/reports/oversight/government/catalog`)
      .subscribe({
        next: (items) => this.catalog.set(items),
        error: (err) => this.error.set(err?.error?.message ?? 'Failed to load report catalog'),
      });
  }

  run(item: ReportCatalogItem) {
    this.activeKey.set(item.key);
    this.error.set(null);
    this.http
      .get<ReportResult>(`${API_BASE}/platform/reports/oversight/government/${item.key}`, {
        params: this.queryParams(),
      })
      .subscribe({
        next: (report) => this.result.set(report),
        error: (err) => this.error.set(err?.error?.message ?? 'Report failed'),
      });
  }

  totalEntries(totals: Record<string, number>) {
    return Object.entries(totals).map(([key, value]) => ({ key, value }));
  }

  barWidth(value: number, series: ReportSeriesPoint[]) {
    const max = Math.max(...series.map((point) => point.value), 1);
    return Math.max((value / max) * 100, value > 0 ? 4 : 0);
  }

  logout() {
    void this.auth.logout();
  }

  private queryParams() {
    const value = this.filters.getRawValue();
    let params = new HttpParams().set('format', 'json');
    if (value.from) {
      params = params.set('from', value.from);
    }
    if (value.to) {
      params = params.set('to', value.to);
    }
    return params;
  }
}