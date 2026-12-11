import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import {
  IconComponent,
  LocationsMapComponent,
  ModalComponent,
  PageHeaderComponent,
  SkeletonComponent,
  coordsForCity,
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
    ModalComponent,
    LocationsMapComponent,
  ],
  template: `
    <pw-page-header
      [crumbs]="[
        { label: 'Home', link: '/' },
        { label: 'Branches' }
      ]"
      title="Branches"
      subtitle="A school can run multiple campuses. Working-branch context follows you across Operations and Learning."
    >
      @if (auth.hasPermission('organization.branches.create')) {
        <button type="button" class="pw-button pw-button-primary" (click)="openModal()">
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
          placeholder="Search branches by name, code, or city..."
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
                <th>City</th>
                <th>Working</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              @for (branch of filteredBranches(); track branch.id) {
                <tr [class.is-selected]="branchContext.branchId() === branch.id">
                  <td>{{ branch.name }}</td>
                  <td>{{ branch.code }}</td>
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
                <tr><td colspan="5" class="pw-table-empty">No branches match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="pw-pagination">
          <span>Showing {{ filteredBranches().length }} of {{ branches().length }} branches</span>
        </div>
      }
    </section>

    <pw-modal
      [open]="modalOpen()"
      title="New branch"
      subtitle="Add a campus to this school’s operational directory."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="form" (ngSubmit)="create()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Name</span>
            <input formControlName="name" placeholder="Main Campus" />
          </label>
          <label class="pw-field">
            <span>City</span>
            <input formControlName="city" placeholder="Abuja" />
          </label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="form.invalid || creating()">
            {{ creating() ? 'Creating…' : 'Create branch' }}
          </button>
        </div>
      </form>
    </pw-modal>
  `,
})
export class BranchesPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly branchContext = inject(BranchContextService);

  readonly branches = signal<BranchSummary[]>([]);
  readonly creating = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly modalOpen = signal(false);
  readonly query = signal('');
  readonly statusFilter = signal('all');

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
      return !q || `${branch.name} ${branch.code} ${branch.city || ''}`.toLowerCase().includes(q);
    });
  });

  activeCount() {
    return this.branches().filter((branch) => branch.status === 'active').length;
  }

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    city: [''],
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

  openModal() {
    this.error.set('');
    this.modalOpen.set(true);
  }

  closeModal() {
    this.modalOpen.set(false);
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
      })
      .subscribe({
        next: () => {
          this.creating.set(false);
          this.form.reset({ name: '', city: '' });
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.creating.set(false);
          this.error.set(err?.error?.message ?? 'Create failed');
        },
      });
  }
}
