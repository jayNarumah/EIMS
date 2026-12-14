import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import {
  IconComponent,
  LocationsMapComponent,
  NIGERIA_STATES,
  PageHeaderComponent,
  SkeletonComponent,
  coordsForCity,
  nigeriaLgaOptions,
  type LocationMapPin,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';
import { slugifyCode } from './form-helpers';

interface BranchSummary {
  id: string;
  code: string;
  name: string;
  status: string;
  city: string | null;
  stateCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

@Component({
  selector: 'pw-branches-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    SkeletonComponent,
    IconComponent,
    LocationsMapComponent,
  ],
  template: `
    @if (creatingForm()) {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Branches', action: 'list' },
          { label: 'New branch' }
        ]"
        title="New branch"
        subtitle="Add a campus with state and LGA so maps and oversight stay accurate."
        (crumbAction)="closeForm()"
      >
        <button type="button" class="pw-button pw-button-secondary" (click)="closeForm()">Cancel</button>
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-form-panel" aria-label="New branch form">
        <form class="pw-form" [formGroup]="form" (ngSubmit)="create()">
          <fieldset class="pw-form-section">
            <legend>Campus</legend>
            <div class="pw-form-grid">
              <label class="pw-field pw-span-2">
                <span>Name</span>
                <input formControlName="name" placeholder="Main Campus" autocomplete="off" />
              </label>
              <label class="pw-field">
                <span>State</span>
                <select formControlName="stateCode" (change)="onStateChange()">
                  <option value="">Select state</option>
                  @for (state of states; track state.code) {
                    <option [value]="state.code">{{ state.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>LGA</span>
                <select formControlName="city" [disabled]="!form.controls.stateCode.value">
                  <option value="">{{ form.controls.stateCode.value ? 'Select LGA' : 'Select state first' }}</option>
                  @for (lga of lgaOptions(); track lga) {
                    <option [value]="lga">{{ lga }}</option>
                  }
                </select>
              </label>
            </div>
          </fieldset>
          <div class="pw-form-actions">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeForm()">Cancel</button>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="form.invalid || creating()">
              {{ creating() ? 'Creating…' : 'Create branch' }}
            </button>
          </div>
        </form>
      </section>
    } @else {
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Branches' }
        ]"
        title="Branches"
        subtitle="A school can run multiple campuses. Working-branch context follows you across Operations and Learning."
      >
        @if (auth.hasPermission('organization.branches.create')) {
          <button type="button" class="pw-button pw-button-primary" (click)="openForm()">
            + New branch
          </button>
        }
      </pw-page-header>

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <section class="pw-group pw-glass" [attr.aria-busy]="loading()">
        <header class="pw-group-head">
          <h2>Campus map</h2>
          <p>{{ mapPins().length }} plotted</p>
        </header>
        @if (loading()) {
          <pw-skeleton preset="list" [rows]="3" />
        } @else {
          <pw-locations-map
            [pins]="mapPins()"
            badgeTitle="Campuses"
            ariaLabel="Map of school campuses"
            [height]="340"
            [zoom]="12"
          />
        }
      </section>

      @if (!loading()) {
        <section class="pw-metrics" aria-label="Branch summary">
          <article class="pw-metric" data-tone="green">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="building" /></span>
            <span class="pw-metric-label">Total Branches</span>
            <strong class="pw-metric-value">{{ branches().length }}</strong>
            <span class="pw-metric-hint">Campus directory</span>
          </article>
          <article class="pw-metric" data-tone="mint">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="heart" /></span>
            <span class="pw-metric-label">Active</span>
            <strong class="pw-metric-value">{{ activeCount() }}</strong>
            <span class="pw-metric-hint">{{ branches().length - activeCount() }} other status</span>
          </article>
          <article class="pw-metric" data-tone="blue">
            <span class="pw-glyph" aria-hidden="true"><pw-icon name="search" /></span>
            <span class="pw-metric-label">Matching Filters</span>
            <strong class="pw-metric-value">{{ filteredBranches().length }}</strong>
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
            (input)="query.set($any($event.target).value || '')"
            placeholder="Search branches by name, code, or LGA..."
            aria-label="Search branches"
          />
        </label>
        <select class="pw-filter" [value]="statusFilter()" (change)="statusFilter.set($any($event.target).value)">
          <option value="all">All Status</option>
          @for (status of statusOptions(); track status) {
            <option [value]="status">{{ status }}</option>
          }
        </select>
      </div>

      <section [attr.aria-busy]="loading()">
        @if (loading()) {
          <pw-skeleton preset="list" [rows]="4" />
        } @else {
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Branch</th>
                  <th>Code</th>
                  <th>State</th>
                  <th>LGA</th>
                  <th>Working</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                @for (branch of filteredBranches(); track branch.id) {
                  <tr [class.is-selected]="branchContext.branchId() === branch.id">
                    <td>{{ branch.name }}</td>
                    <td>{{ branch.code }}</td>
                    <td>{{ stateLabel(branch.stateCode) }}</td>
                    <td>{{ branch.city || '—' }}</td>
                    <td>
                      @if (branchContext.branchId() === branch.id) {
                        <span class="pw-pill" data-tone="positive">Working</span>
                      } @else {
                        <button type="button" class="pw-button pw-button-secondary" (click)="selectWorking(branch.id)">
                          Work here
                        </button>
                      }
                    </td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="branch.status === 'active' ? 'positive' : null">
                        {{ branch.status }}
                      </span>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="pw-table-empty">No branches match these filters.</td></tr>
                }
              </tbody>
            </table>
          </div>
          <div class="pw-pagination">
            <span>Showing {{ filteredBranches().length }} of {{ branches().length }} branches</span>
          </div>
        }
      </section>
    }
  `,
})
export class BranchesPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly branchContext = inject(BranchContextService);
  readonly states = NIGERIA_STATES;

  readonly branches = signal<BranchSummary[]>([]);
  readonly creating = signal(false);
  readonly creatingForm = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly query = signal('');
  readonly statusFilter = signal('all');
  readonly lgaTick = signal(0);

  readonly statusOptions = computed(() =>
    Array.from(new Set(this.branches().map((branch) => branch.status))).sort(),
  );

  readonly filteredBranches = computed(() => {
    const q = this.query().trim().toLowerCase();
    const status = this.statusFilter();
    return this.branches().filter((branch) => {
      if (status !== 'all' && branch.status !== status) {
        return false;
      }
      return (
        !q ||
        `${branch.name} ${branch.code} ${branch.city || ''} ${branch.stateCode || ''}`
          .toLowerCase()
          .includes(q)
      );
    });
  });

  activeCount() {
    return this.branches().filter((branch) => branch.status === 'active').length;
  }

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    stateCode: ['', Validators.required],
    city: ['', Validators.required],
  });

  readonly mapPins = computed((): LocationMapPin[] => {
    const pins: LocationMapPin[] = [];
    for (const branch of this.branches()) {
      const geo =
        branch.latitude != null && branch.longitude != null
          ? { latitude: branch.latitude, longitude: branch.longitude }
          : coordsForCity(branch.city);
      if (!geo) {
        continue;
      }
      pins.push({
        id: branch.id,
        label: branch.name,
        latitude: geo.latitude,
        longitude: geo.longitude,
        detail: branch.city
          ? `${branch.code} · ${branch.city}`
          : `${branch.code} · ${branch.status}`,
      });
    }
    return pins;
  });

  ngOnInit() {
    this.reload();
  }

  lgaOptions() {
    this.lgaTick();
    return nigeriaLgaOptions(this.form.controls.stateCode.value, this.form.controls.city.value);
  }

  onStateChange() {
    this.form.patchValue({ city: '' });
    this.lgaTick.update((n) => n + 1);
  }

  stateLabel(code?: string | null) {
    if (!code) {
      return '—';
    }
    return this.states.find((state) => state.code === code)?.name ?? code;
  }

  openForm() {
    this.error.set('');
    this.form.reset({ name: '', stateCode: '', city: '' });
    this.lgaTick.update((n) => n + 1);
    this.creatingForm.set(true);
  }

  closeForm() {
    this.creatingForm.set(false);
  }

  selectWorking(branchId: string) {
    this.branchContext.setBranchId(branchId);
  }

  reload() {
    this.loading.set(true);
    this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
      next: (rows) => {
        this.branches.set(rows);
        this.loading.set(false);
        this.error.set('');
        void this.branchContext.reload();
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message ?? 'Failed to load branches');
      },
    });
  }

  create() {
    if (this.form.invalid) {
      return;
    }
    this.creating.set(true);
    const raw = this.form.getRawValue();
    this.http
      .post<BranchSummary>(`${API_BASE}/tenant/branches`, {
        code: slugifyCode(raw.name, 'branch'),
        name: raw.name,
        city: raw.city || undefined,
        stateCode: raw.stateCode || undefined,
      })
      .subscribe({
        next: () => {
          this.creating.set(false);
          this.form.reset({ name: '', stateCode: '', city: '' });
          this.closeForm();
          this.reload();
        },
        error: (err) => {
          this.creating.set(false);
          this.error.set(err?.error?.message ?? 'Create failed');
        },
      });
  }
}
