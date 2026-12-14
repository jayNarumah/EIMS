import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { PageHeaderComponent, SkeletonComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface ReportCatalogItem {
  key: string;
  title: string;
  description: string;
  category: string;
  supportsComparison: boolean;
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
  filters: Record<string, unknown>;
  totals: Record<string, number>;
  series: ReportSeriesPoint[];
  comparison: {
    totals: Record<string, number>;
    series: ReportSeriesPoint[];
    deltas: Record<string, number>;
  } | null;
  rows: Array<Record<string, unknown>>;
  validated: { rowCount: number; totalsMatchRows: boolean };
}

interface JurisdictionOption {
  code: string;
  name: string;
}

type OversightAudience = 'government' | 'ngo';

const METRIC_OPTIONS: Array<{ key: string; label: string; group: string }> = [
  { key: 'schools', label: 'Schools', group: 'Coverage' },
  { key: 'students', label: 'Students', group: 'Coverage' },
  { key: 'staff', label: 'Staff', group: 'Coverage' },
  { key: 'studentsWithDisability', label: 'Students with disability', group: 'Inclusion' },
  { key: 'staffWithDisability', label: 'Staff with disability', group: 'Inclusion' },
  { key: 'branches', label: 'Branches', group: 'Structure' },
  { key: 'classes', label: 'Classes', group: 'Structure' },
  { key: 'enrollments', label: 'Enrollments', group: 'Structure' },
  { key: 'attendanceEvents', label: 'Attendance events', group: 'Attendance' },
  { key: 'attendancePresent', label: 'Present', group: 'Attendance' },
  { key: 'attendanceLate', label: 'Late', group: 'Attendance' },
  { key: 'attendanceAbsent', label: 'Absent', group: 'Attendance' },
  { key: 'presentRate', label: 'Present rate %', group: 'Attendance' },
  { key: 'feeCollectionRate', label: 'Collection rate %', group: 'Finance' },
  { key: 'examResults', label: 'Exam results', group: 'Learning' },
  { key: 'examLocked', label: 'Locked results', group: 'Learning' },
  { key: 'lmsCourses', label: 'LMS courses', group: 'Learning' },
  { key: 'lmsAssignments', label: 'LMS assignments', group: 'Learning' },
  { key: 'pupilTeacherRatio', label: 'Pupil–teacher ratio', group: 'Ratios' },
];

const SCHOOL_TYPE_OPTIONS = [
  { value: 'government', label: 'Government' },
  { value: 'private', label: 'Private' },
  { value: 'faith_based', label: 'Faith-based' },
  { value: 'community', label: 'Community' },
  { value: 'other', label: 'Other' },
] as const;

const JURISDICTION_FALLBACK: JurisdictionOption[] = [
  { code: 'NG-ZA', name: 'Zamfara State' },
  { code: 'NG-KD', name: 'Kaduna State' },
  { code: 'NG-ZA-GUS', name: 'Gusau LGA' },
  { code: 'NG-ZA-KNM', name: 'Kaura Namoda LGA' },
  { code: 'NG-ZA-TMF', name: 'Talata Mafara LGA' },
  { code: 'NG-KD-MET', name: 'Kaduna Metropolitan LGA' },
];

@Component({
  selector: 'pw-oversight-generate-report',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    SkeletonComponent,
    RouterLink,
    DatePipe,
    DecimalPipe,
  ],
  template: `
    <div class="pw-page pw-gen">
      <pw-page-header
        [brand]="brand"
        [crumbs]="crumbs"
        title="Generate report"
        [subtitle]="subtitle"
      >
        <div class="pw-gen-actions">
          <a class="pw-button pw-button-secondary" [routerLink]="homeLink">Back to overview</a>
          @if (canExport() && result()) {
            <button type="button" class="pw-button pw-button-secondary" [disabled]="busy()" (click)="exportCsv()">
              Export CSV
            </button>
          }
          <button
            type="button"
            class="pw-button pw-button-primary"
            [disabled]="busy() || !selected()"
            (click)="run()"
          >
            {{ busy() ? 'Generating…' : 'Generate' }}
          </button>
        </div>
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <div class="pw-gen-layout">
        <aside class="pw-group pw-glass pw-gen-catalog" [attr.aria-busy]="loadingCatalog()">
          <header class="pw-group-head">
            <h2>Templates</h2>
            <p>{{ catalog().length }}</p>
          </header>
          @if (loadingCatalog()) {
            <pw-skeleton preset="list" [rows]="6" />
          } @else {
            <label class="pw-search">
              <input
                type="search"
                placeholder="Filter templates"
                [value]="catalogQuery()"
                (input)="onCatalogQuery($event)"
                aria-label="Filter report templates"
              />
            </label>
            <ul class="pw-list pw-gen-template-list">
              @for (item of visibleCatalog(); track item.key) {
                <li>
                  <button
                    type="button"
                    class="pw-gen-template"
                    [class.is-active]="selected()?.key === item.key"
                    (click)="selectTemplate(item)"
                  >
                    <strong>{{ item.title }}</strong>
                    <span>{{ item.category }} · {{ item.description }}</span>
                  </button>
                </li>
              } @empty {
                <li class="pw-row">
                  <div class="pw-row-copy">
                    <strong>No templates</strong>
                    <span>No oversight reports are available for this desk.</span>
                  </div>
                </li>
              }
            </ul>
          }
        </aside>

        <div class="pw-gen-main">
          <section class="pw-group pw-glass">
            <header class="pw-group-head">
              <h2>Builder</h2>
              @if (selected(); as report) {
                <p>{{ report.title }}</p>
              }
            </header>

            @if (!selected()) {
              <p class="pw-hint">Choose a template to configure filters, metrics, and grouping.</p>
            } @else {
              <form class="pw-form pw-gen-form" [formGroup]="filters" (ngSubmit)="run()">
                <div class="pw-gen-presets" role="group" aria-label="Period presets">
                  <button type="button" class="pw-button pw-button-secondary" (click)="applyPreset('30d')">
                    Last 30 days
                  </button>
                  <button type="button" class="pw-button pw-button-secondary" (click)="applyPreset('term')">
                    This term
                  </button>
                  <button type="button" class="pw-button pw-button-secondary" (click)="applyPreset('ytd')">
                    Year to date
                  </button>
                  <button type="button" class="pw-button pw-button-secondary" (click)="applyPreset('clear')">
                    Clear dates
                  </button>
                </div>

                <div class="pw-gen-grid">
                  <label class="pw-field">
                    <span>From</span>
                    <input type="date" formControlName="from" />
                  </label>
                  <label class="pw-field">
                    <span>To</span>
                    <input type="date" formControlName="to" />
                  </label>
                  @if (selected()!.supportsComparison) {
                    <label class="pw-field">
                      <span>Compare from</span>
                      <input type="date" formControlName="compareFrom" />
                    </label>
                    <label class="pw-field">
                      <span>Compare to</span>
                      <input type="date" formControlName="compareTo" />
                    </label>
                  }
                  <label class="pw-field">
                    <span>Group by</span>
                    <span class="pw-select">
                      <select formControlName="groupBy">
                        <option value="school">School</option>
                        <option value="jurisdiction">Jurisdiction / LGA</option>
                        <option value="schoolType">School type</option>
                      </select>
                    </span>
                  </label>
                  @if (isComposite()) {
                    <label class="pw-field">
                      <span>Chart metric</span>
                      <span class="pw-select">
                        <select formControlName="seriesMetric">
                          @for (metric of selectedMetrics(); track metric) {
                            <option [value]="metric">{{ metricLabel(metric) }}</option>
                          }
                        </select>
                      </span>
                    </label>
                  }
                </div>

                <fieldset class="pw-gen-fieldset">
                  <legend>Jurisdictions</legend>
                  <div class="pw-gen-chips">
                    @for (item of jurisdictions(); track item.code) {
                      <label class="pw-gen-chip">
                        <input
                          type="checkbox"
                          [checked]="selectedJurisdictions().includes(item.code)"
                          (change)="toggleJurisdiction(item.code, $event)"
                        />
                        <span>{{ item.name }}</span>
                      </label>
                    }
                  </div>
                  <p class="pw-hint">Leave all unchecked to include every jurisdiction in scope.</p>
                </fieldset>

                <fieldset class="pw-gen-fieldset">
                  <legend>School types</legend>
                  <div class="pw-gen-chips">
                    @for (item of schoolTypeOptions; track item.value) {
                      <label class="pw-gen-chip">
                        <input
                          type="checkbox"
                          [checked]="selectedSchoolTypes().includes(item.value)"
                          (change)="toggleSchoolType(item.value, $event)"
                        />
                        <span>{{ item.label }}</span>
                      </label>
                    }
                  </div>
                </fieldset>

                @if (isComposite()) {
                  <fieldset class="pw-gen-fieldset">
                    <legend>Metrics</legend>
                    <div class="pw-gen-metric-groups">
                      @for (group of metricGroups; track group) {
                        <div class="pw-gen-metric-group">
                          <strong>{{ group }}</strong>
                          <div class="pw-gen-chips">
                            @for (metric of metricsInGroup(group); track metric.key) {
                              <label class="pw-gen-chip">
                                <input
                                  type="checkbox"
                                  [checked]="selectedMetrics().includes(metric.key)"
                                  (change)="toggleMetric(metric.key, $event)"
                                />
                                <span>{{ metric.label }}</span>
                              </label>
                            }
                          </div>
                        </div>
                      }
                    </div>
                    <div class="pw-gen-presets">
                      <button type="button" class="pw-button pw-button-secondary" (click)="selectAllMetrics()">
                        All metrics
                      </button>
                      <button type="button" class="pw-button pw-button-secondary" (click)="selectCoreMetrics()">
                        Core set
                      </button>
                    </div>
                  </fieldset>
                }

                <div class="pw-actions">
                  <button type="submit" class="pw-button pw-button-primary" [disabled]="busy()">
                    {{ busy() ? 'Generating…' : 'Generate report' }}
                  </button>
                  @if (canExport()) {
                    <button type="button" class="pw-button pw-button-secondary" [disabled]="busy()" (click)="exportCsv()">
                      Export CSV
                    </button>
                  }
                </div>
              </form>
            }
          </section>

          @if (busy() && !result()) {
            <section class="pw-group pw-glass">
              <pw-skeleton preset="list" [rows]="5" />
            </section>
          }

          @if (result(); as data) {
            <section class="pw-group pw-glass">
              <header class="pw-group-head">
                <h2>{{ data.title }}</h2>
                <p>
                  {{ data.generatedAt | date: 'medium' }} · {{ data.validated.rowCount | number }} rows ·
                  {{ data.validated.totalsMatchRows ? 'Validated' : 'Check totals' }}
                </p>
              </header>

              <div class="pw-gen-kpis">
                @for (entry of totalEntries(data.totals); track entry.key) {
                  <article class="pw-gen-kpi">
                    <span>{{ metricLabel(entry.key) }}</span>
                    <strong>{{ entry.value | number }}</strong>
                    @if (deltaFor(data, entry.key); as delta) {
                      <em [attr.data-tone]="deltaTone(delta)">
                        {{ deltaLabel(delta) }}
                      </em>
                    }
                  </article>
                }
              </div>

              @if (data.series.length) {
                <div class="pw-chart" aria-label="Series chart">
                  @for (point of data.series; track point.key) {
                    <div class="pw-chart-row">
                      <span>{{ point.label }}</span>
                      <div class="pw-chart-track">
                        <div class="pw-chart-bar" [style.width.%]="barWidth(point.value, data.series)"></div>
                      </div>
                      <strong>{{ point.value | number }}</strong>
                    </div>
                  }
                </div>
              }

              <div class="pw-gen-table-wrap">
                <table class="pw-gen-table">
                  <thead>
                    <tr>
                      @for (column of tableColumns(data); track column) {
                        <th>{{ metricLabel(column) }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of data.rows; track $index) {
                      <tr>
                        @for (column of tableColumns(data); track column) {
                          <td>{{ formatCell(row[column]) }}</td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>

              @if (data.comparison) {
                <header class="pw-group-head" style="margin-top: 1rem">
                  <h2>Comparison deltas</h2>
                </header>
                <ul class="pw-list">
                  @for (entry of totalEntries(data.comparison.deltas); track entry.key) {
                    <li class="pw-row">
                      <div class="pw-row-copy">
                        <strong>{{ metricLabel(entry.key) }}</strong>
                        <span>{{ deltaLabel(entry.value) }} vs prior period</span>
                      </div>
                    </li>
                  }
                </ul>
              }
            </section>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .pw-gen .pw-group {
        box-shadow: none;
      }
      .pw-gen-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem;
        align-items: center;
      }
      .pw-gen-layout {
        display: grid;
        grid-template-columns: minmax(15rem, 18.5rem) minmax(0, 1fr);
        gap: 0.85rem;
        align-items: start;
      }
      @media (max-width: 960px) {
        .pw-gen-layout {
          grid-template-columns: 1fr;
        }
      }
      .pw-gen-catalog {
        position: sticky;
        top: 0.75rem;
      }
      .pw-gen-template-list {
        display: grid;
        gap: 0.45rem;
        max-height: min(70vh, 40rem);
        overflow: auto;
        padding-right: 0.15rem;
      }
      .pw-gen-template {
        width: 100%;
        text-align: left;
        display: grid;
        gap: 0.2rem;
        padding: 0.8rem 0.9rem;
        border-radius: var(--pw-radius-control, 0.625rem);
        border: 1px solid var(--pw-separator);
        background: var(--pw-elevated);
        color: inherit;
        cursor: pointer;
        transition: border-color 160ms ease, background 160ms ease;
      }
      .pw-gen-template strong {
        font-size: 0.9rem;
        font-weight: 650;
        color: var(--pw-label);
      }
      .pw-gen-template span {
        font-size: 0.75rem;
        color: var(--pw-tertiary);
        line-height: 1.4;
      }
      .pw-gen-template:hover {
        border-color: color-mix(in srgb, var(--pw-accent) 28%, var(--pw-separator));
      }
      .pw-gen-template.is-active {
        border-color: color-mix(in srgb, var(--pw-accent) 45%, var(--pw-separator));
        background: color-mix(in srgb, var(--pw-accent) 8%, var(--pw-elevated));
        box-shadow: inset 3px 0 0 var(--pw-accent);
      }
      .pw-gen-form {
        display: grid;
        gap: 1rem;
      }
      .pw-gen-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
        gap: 0.75rem;
      }
      .pw-gen-presets {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
      }
      .pw-gen-fieldset {
        margin: 0;
        padding: 0.85rem 1rem;
        border-radius: var(--pw-radius-panel, 0.75rem);
        border: 1px solid var(--pw-separator);
        background: var(--pw-fill);
      }
      .pw-gen-fieldset legend {
        padding: 0 0.4rem;
        font-size: 0.72rem;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--pw-tertiary);
      }
      .pw-gen-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
      }
      .pw-gen-chip {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        padding: 0.4rem 0.65rem;
        border-radius: var(--pw-radius-control, 0.625rem);
        background: var(--pw-elevated);
        border: 1px solid var(--pw-separator);
        font-size: 0.8rem;
        color: var(--pw-label);
        cursor: pointer;
      }
      .pw-gen-chip:has(input:checked) {
        border-color: color-mix(in srgb, var(--pw-accent) 40%, var(--pw-separator));
        background: color-mix(in srgb, var(--pw-accent) 8%, var(--pw-elevated));
      }
      .pw-gen-metric-groups {
        display: grid;
        gap: 0.85rem;
      }
      .pw-gen-metric-group {
        display: grid;
        gap: 0.5rem;
      }
      .pw-gen-metric-group strong {
        font-size: 0.72rem;
        color: var(--pw-tertiary);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .pw-gen-kpis {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
        gap: 0.65rem;
        margin-bottom: 1rem;
        align-items: stretch;
      }
      .pw-gen-kpi {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        height: 100%;
        min-height: 5rem;
        padding: 0.85rem 0.95rem;
        border-radius: var(--pw-radius-panel, 0.75rem);
        background: var(--pw-elevated);
        border: 1px solid var(--pw-separator);
        box-sizing: border-box;
      }
      .pw-gen-kpi span {
        font-size: 0.72rem;
        font-weight: 550;
        color: var(--pw-tertiary);
      }
      .pw-gen-kpi strong {
        margin-top: auto;
        font-family: var(--pw-font-display);
        font-size: 1.35rem;
        font-weight: 700;
        letter-spacing: -0.03em;
        font-variant-numeric: tabular-nums;
        color: var(--pw-label);
      }
      .pw-gen-kpi em {
        font-style: normal;
        font-size: 0.75rem;
        font-weight: 550;
      }
      .pw-gen-kpi em[data-tone='positive'] {
        color: var(--pw-positive-fg);
      }
      .pw-gen-kpi em[data-tone='danger'] {
        color: var(--pw-danger);
      }
      .pw-gen-table-wrap {
        overflow: auto;
        border-radius: var(--pw-radius-panel, 0.75rem);
        border: 1px solid var(--pw-separator);
      }
      .pw-gen-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.84rem;
      }
      .pw-gen-table th,
      .pw-gen-table td {
        padding: 0.7rem 0.8rem;
        text-align: left;
        border-bottom: 1px solid var(--pw-separator);
        white-space: nowrap;
      }
      .pw-gen-table tbody tr:last-child td {
        border-bottom: 0;
      }
      .pw-gen-table th {
        background: var(--pw-fill);
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--pw-tertiary);
        position: sticky;
        top: 0;
      }
      .pw-gen-table tbody tr:hover td {
        background: var(--pw-fill);
      }
      .pw-search {
        display: block;
        margin-bottom: 0.65rem;
      }
      .pw-search input {
        width: 100%;
      }
      .pw-gen-main {
        display: grid;
        gap: 0.85rem;
      }
    `,
  ],
})
export class OversightGenerateReportComponent implements OnInit {
  @Input({ required: true }) audience!: OversightAudience;
  @Input() brand = 'Oversight';
  @Input() homeLabel = 'Overview';

  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly catalog = signal<ReportCatalogItem[]>([]);
  readonly loadingCatalog = signal(true);
  readonly selected = signal<ReportCatalogItem | null>(null);
  readonly result = signal<ReportResult | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly catalogQuery = signal('');
  readonly selectedMetrics = signal<string[]>([
    'schools',
    'students',
    'staff',
    'attendanceEvents',
    'presentRate',
    'feeCollectionRate',
    'examResults',
  ]);
  readonly selectedJurisdictions = signal<string[]>([]);
  readonly selectedSchoolTypes = signal<string[]>([]);
  readonly jurisdictions = signal<JurisdictionOption[]>(JURISDICTION_FALLBACK);

  readonly schoolTypeOptions = SCHOOL_TYPE_OPTIONS;
  readonly metricGroups = [...new Set(METRIC_OPTIONS.map((row) => row.group))];

  readonly filters = this.fb.nonNullable.group({
    from: [''],
    to: [''],
    compareFrom: [''],
    compareTo: [''],
    groupBy: ['school'],
    seriesMetric: ['students'],
  });

  readonly visibleCatalog = computed(() => {
    const q = this.catalogQuery().trim().toLowerCase();
    const rows = this.catalog();
    if (!q) {
      return rows;
    }
    return rows.filter((item) =>
      [item.title, item.category, item.description, item.key]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  });

  get homeLink() {
    return this.audience === 'government' ? '/gov' : '/ngo';
  }

  get crumbs() {
    return [
      { label: this.homeLabel, link: this.homeLink },
      { label: 'Generate report' },
    ];
  }

  get subtitle() {
    return this.audience === 'government'
      ? 'Jurisdiction aggregates with flexible metrics and CSV export. Finance shows collection rate only.'
      : 'Programme aggregates with flexible metrics and CSV export. Finance shows collection rate only.';
  }

  ngOnInit() {
    this.loadCatalog();
    this.loadJurisdictionOptions();
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 30);
    this.filters.patchValue({
      from: this.toDateInput(start),
      to: this.toDateInput(end),
    });
  }

  canExport() {
    return this.auth.hasPermission('oversight.reports.export');
  }

  isComposite() {
    const key = this.selected()?.key ?? '';
    return key.includes('custom.composite') || key.includes('.summary');
  }

  onCatalogQuery(event: Event) {
    this.catalogQuery.set((event.target as HTMLInputElement).value);
  }

  selectTemplate(item: ReportCatalogItem) {
    this.selected.set(item);
    this.result.set(null);
    this.error.set('');
    if (item.key.includes('custom.composite')) {
      this.selectAllMetrics();
    } else if (item.key.includes('.summary')) {
      this.selectCoreMetrics();
    }
    const series = this.selectedMetrics().find((metric) => metric !== 'schools') ?? 'students';
    this.filters.patchValue({ seriesMetric: series });
  }

  toggleMetric(key: string, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    const current = this.selectedMetrics();
    const next = checked ? [...new Set([...current, key])] : current.filter((row) => row !== key);
    this.selectedMetrics.set(next.length ? next : current);
    if (!this.selectedMetrics().includes(this.filters.controls.seriesMetric.value)) {
      this.filters.patchValue({ seriesMetric: this.selectedMetrics()[0] });
    }
  }

  selectAllMetrics() {
    this.selectedMetrics.set(METRIC_OPTIONS.map((row) => row.key));
  }

  selectCoreMetrics() {
    this.selectedMetrics.set([
      'schools',
      'students',
      'staff',
      'attendanceEvents',
      'presentRate',
      'feeCollectionRate',
      'examResults',
      'lmsCourses',
    ]);
  }

  toggleJurisdiction(code: string, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    const current = this.selectedJurisdictions();
    this.selectedJurisdictions.set(
      checked ? [...new Set([...current, code])] : current.filter((row) => row !== code),
    );
  }

  toggleSchoolType(value: string, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    const current = this.selectedSchoolTypes();
    this.selectedSchoolTypes.set(
      checked ? [...new Set([...current, value])] : current.filter((row) => row !== value),
    );
  }

  metricsInGroup(group: string) {
    return METRIC_OPTIONS.filter((row) => row.group === group);
  }

  metricLabel(key: string) {
    return METRIC_OPTIONS.find((row) => row.key === key)?.label ?? this.humanize(key);
  }

  applyPreset(kind: '30d' | 'term' | 'ytd' | 'clear') {
    if (kind === 'clear') {
      this.filters.patchValue({ from: '', to: '', compareFrom: '', compareTo: '' });
      return;
    }
    const end = new Date();
    const start = new Date();
    if (kind === '30d') {
      start.setDate(end.getDate() - 30);
    } else if (kind === 'term') {
      start.setMonth(end.getMonth() - 3);
    } else {
      start.setMonth(0, 1);
    }
    this.filters.patchValue({
      from: this.toDateInput(start),
      to: this.toDateInput(end),
    });
  }

  run() {
    const item = this.selected();
    if (!item) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.http
      .get<ReportResult>(this.url(item.key), { params: this.queryParams('json') })
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.result.set(result);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Failed to generate report');
        },
      });
  }

  exportCsv() {
    const item = this.selected();
    if (!item || !this.canExport()) {
      return;
    }
    this.busy.set(true);
    this.http
      .get(this.url(item.key), { params: this.queryParams('csv'), responseType: 'blob' })
      .subscribe({
        next: (blob) => {
          this.busy.set(false);
          const href = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = href;
          anchor.download = `${item.key}-${new Date().toISOString().slice(0, 10)}.csv`;
          anchor.click();
          URL.revokeObjectURL(href);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Export failed');
        },
      });
  }

  totalEntries(totals: Record<string, number>) {
    return Object.entries(totals).map(([key, value]) => ({ key, value }));
  }

  tableColumns(data: ReportResult) {
    const preferred = [
      'groupLabel',
      'schoolName',
      'jurisdictionCode',
      'schoolType',
      ...this.selectedMetrics(),
      'students',
      'staff',
      'activeStudents',
      'present',
      'events',
      'presentRate',
      'feeCollectionRate',
      'examResults',
      'examLocked',
      'lmsCourses',
      'lmsAssignments',
      'branches',
      'classes',
      'enrollments',
    ];
    const keys = new Set<string>();
    for (const row of data.rows) {
      for (const key of Object.keys(row)) {
        if (key === 'groupKey' || key === 'schoolId' || key === 'schoolSlug') {
          continue;
        }
        keys.add(key);
      }
    }
    const ordered = preferred.filter((key) => keys.has(key));
    for (const key of keys) {
      if (!ordered.includes(key)) {
        ordered.push(key);
      }
    }
    return ordered;
  }

  formatCell(value: unknown) {
    if (value == null || value === '') {
      return '—';
    }
    if (typeof value === 'number') {
      return new Intl.NumberFormat('en').format(value);
    }
    return String(value);
  }

  barWidth(value: number, series: ReportSeriesPoint[]) {
    const max = Math.max(...series.map((point) => point.value), 1);
    return Math.max((value / max) * 100, value > 0 ? 4 : 0);
  }

  deltaFor(data: ReportResult, key: string): number | null {
    const deltas = data.comparison?.deltas;
    if (!deltas || deltas[key] == null) {
      return null;
    }
    return deltas[key];
  }

  deltaTone(value: number) {
    if (value > 0) return 'positive';
    if (value < 0) return 'danger';
    return 'neutral';
  }

  deltaLabel(value: number) {
    return new Intl.NumberFormat('en', { signDisplay: 'exceptZero' }).format(value);
  }

  private loadCatalog() {
    this.loadingCatalog.set(true);
    this.http
      .get<ReportCatalogItem[]>(`${API_BASE}/platform/reports/oversight/${this.audience}/catalog`)
      .subscribe({
        next: (items) => {
          this.catalog.set(items);
          this.loadingCatalog.set(false);
          const preferred =
            items.find((item) => item.key.includes('.summary')) ??
            items.find((item) => item.key.includes('custom.composite')) ??
            items[0];
          if (preferred) {
            this.selectTemplate(preferred);
          }
        },
        error: (err) => {
          this.loadingCatalog.set(false);
          this.error.set(err?.error?.message ?? 'Failed to load report catalog');
        },
      });
  }

  private loadJurisdictionOptions() {
    this.http
      .get<{
        byJurisdiction?: Array<{ code: string; name: string }>;
      }>(`${API_BASE}/platform/reports/oversight/${this.audience}/dashboard`)
      .subscribe({
        next: (dashboard) => {
          const rows = dashboard.byJurisdiction ?? [];
          if (rows.length) {
            this.jurisdictions.set(
              rows.map((row) => ({ code: row.code, name: row.name || row.code })),
            );
          }
        },
        error: () => undefined,
      });
  }

  private url(key: string) {
    return `${API_BASE}/platform/reports/oversight/${this.audience}/${key}`;
  }

  private queryParams(format: 'json' | 'csv') {
    const value = this.filters.getRawValue();
    let params = new HttpParams().set('format', format);
    if (value.from) params = params.set('from', value.from);
    if (value.to) params = params.set('to', value.to);
    if (value.compareFrom) params = params.set('compareFrom', value.compareFrom);
    if (value.compareTo) params = params.set('compareTo', value.compareTo);
    if (value.groupBy) params = params.set('groupBy', value.groupBy);
    const jurisdictions = this.selectedJurisdictions();
    if (jurisdictions.length) {
      params = params.set('jurisdictionCode', jurisdictions.join(','));
    }
    const schoolTypes = this.selectedSchoolTypes();
    if (schoolTypes.length) {
      params = params.set('schoolType', schoolTypes.join(','));
    }
    if (this.isComposite()) {
      params = params.set('metrics', this.selectedMetrics().join(','));
      if (value.seriesMetric) {
        params = params.set('seriesMetric', value.seriesMetric);
      }
    }
    return params;
  }

  private toDateInput(date: Date) {
    return date.toISOString().slice(0, 10);
  }

  private humanize(key: string) {
    return key
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (char) => char.toUpperCase());
  }
}
