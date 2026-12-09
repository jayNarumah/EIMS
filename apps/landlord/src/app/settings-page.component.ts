import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface SettingValue {
  id: string;
  key: string;
  value: unknown;
  valueType: string;
  revision: number;
  updatedAt: string;
}

@Component({
  selector: 'pw-settings-page',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, PageHeaderComponent],
  template: `
    <pw-page-header
      brand="Control plane"
      title="Settings"
      subtitle="Typed platform settings with revision history on the server."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <section class="pw-group pw-glass">
      <header class="pw-group-head">
        <h2>Platform</h2>
        <p>{{ settings().length }} keys</p>
      </header>

      @if (loading()) {
        <div class="pw-skeletons" aria-hidden="true">
          <div class="pw-skeleton"></div>
          <div class="pw-skeleton"></div>
        </div>
      } @else {
        <ul class="pw-list">
          @for (setting of settings(); track setting.id) {
            <li class="pw-row">
              <div class="pw-row-copy" style="grid-column: 1 / -1">
                <strong>{{ setting.key }}</strong>
                <span>Revision {{ setting.revision }} · {{ setting.updatedAt | date: 'medium' }}</span>
                <pre class="setting-json">{{ setting.value | json }}</pre>
              </div>
            </li>
          }
        </ul>
      }
    </section>

    @if (auth.hasPermission('platform.settings.update')) {
      <section class="pw-group pw-glass" style="margin-top: 1rem">
        <header class="pw-group-head">
          <h2>Update setting</h2>
        </header>
        <form class="pw-form" [formGroup]="form" (ngSubmit)="save()">
          <div class="pw-inset">
            <label class="pw-field">
              <span>Key</span>
              <input formControlName="key" placeholder="platform.support.email" />
            </label>
            <label class="pw-field">
              <span>JSON value</span>
              <input formControlName="valueJson" placeholder='"support@plentywise.local"' />
            </label>
          </div>
          <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || saving()">
            {{ saving() ? 'Saving…' : 'Save' }}
          </button>
        </form>
      </section>
    }
  `,
  styles: [
    `
      .setting-json {
        margin: 0.4rem 0 0;
        white-space: pre-wrap;
        word-break: break-word;
        font-size: 12px;
        color: var(--pw-secondary);
      }
    `,
  ],
})
export class SettingsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly settings = signal<SettingValue[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    key: ['platform.support.email', Validators.required],
    valueJson: ['"support@plentywise.local"', Validators.required],
  });

  ngOnInit() {
    this.reload();
  }

  reload() {
    this.loading.set(true);
    this.http.get<SettingValue[]>(`${API_BASE}/platform/settings`).subscribe({
      next: (rows) => {
        this.settings.set(rows);
        this.loading.set(false);
        this.error.set('');
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message ?? err?.message ?? 'Failed to load settings');
      },
    });
  }

  save() {
    if (this.form.invalid) {
      return;
    }
    const { key, valueJson } = this.form.getRawValue();
    let value: unknown;
    try {
      value = JSON.parse(valueJson);
    } catch {
      this.error.set('Value must be valid JSON');
      return;
    }
    this.saving.set(true);
    this.http.put<SettingValue>(`${API_BASE}/platform/settings/${encodeURIComponent(key)}`, { value }).subscribe({
      next: () => {
        this.saving.set(false);
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? err?.message ?? 'Save failed');
      },
    });
  }
}
