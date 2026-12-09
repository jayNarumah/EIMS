import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface BranchSummary {
  id: string;
  code: string;
  name: string;
  status: string;
  city: string | null;
}

@Component({
  selector: 'pw-branches-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent],
  template: `
    <pw-page-header
      brand="Organization"
      title="Branches"
      subtitle="Branch creation is limited by the institution plan entitlement."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <div class="pw-columns">
      @if (auth.hasPermission('organization.branches.create')) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New branch</h2>
          </header>
          <form class="pw-form" [formGroup]="form" (ngSubmit)="create()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Code</span>
                <input formControlName="code" placeholder="main" />
              </label>
              <label class="pw-field">
                <span>Name</span>
                <input formControlName="name" placeholder="Main Campus" />
              </label>
              <label class="pw-field">
                <span>City</span>
                <input formControlName="city" placeholder="Abuja" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || creating()">
              {{ creating() ? 'Creating…' : 'Create branch' }}
            </button>
          </form>
        </section>
      }

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Directory</h2>
          <p>{{ branches().length }}</p>
        </header>
        <ul class="pw-list">
          @for (branch of branches(); track branch.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ branch.name }}</strong>
                <span>{{ branch.code }} · {{ branch.city || 'No city' }}</span>
              </div>
              <span class="pw-pill">{{ branch.status }}</span>
            </li>
          }
        </ul>
      </section>
    </div>
  `,
})
export class BranchesPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly branches = signal<BranchSummary[]>([]);
  readonly creating = signal(false);
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    name: ['', Validators.required],
    city: [''],
  });

  ngOnInit() {
    this.reload();
  }

  reload() {
    this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
      next: (rows) => {
        this.branches.set(rows);
        this.error.set('');
      },
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load branches'),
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
        code: raw.code,
        name: raw.name,
        city: raw.city || undefined,
      })
      .subscribe({
        next: () => {
          this.creating.set(false);
          this.form.reset({ code: '', name: '', city: '' });
          this.reload();
        },
        error: (err) => {
          this.creating.set(false);
          this.error.set(err?.error?.message ?? 'Create failed');
        },
      });
  }
}
