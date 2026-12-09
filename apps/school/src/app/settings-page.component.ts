import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface SettingValue {
  id: string;
  key: string;
  value: unknown;
  revision: number;
  scopeType: string;
}

@Component({
  selector: 'pw-settings-page',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, PageHeaderComponent],
  template: `
    <pw-page-header
      brand="Configuration"
      title="Settings"
      subtitle="Tenant settings with revision history. Branch overrides use a branch scope id."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <section class="pw-group pw-glass">
      <header class="pw-group-head">
        <h2>Effective keys</h2>
        <p>{{ settings().length }}</p>
      </header>
      <ul class="pw-list">
        @for (setting of settings(); track setting.id) {
          <li class="pw-row">
            <div class="pw-row-copy" style="grid-column: 1 / -1">
              <strong>{{ setting.key }}</strong>
              <span>{{ setting.scopeType }} · rev {{ setting.revision }}</span>
              <pre class="setting-json">{{ setting.value | json }}</pre>
            </div>
          </li>
        }
      </ul>
    </section>

    @if (auth.hasPermission('settings.values.update')) {
      <section class="pw-group pw-glass" style="margin-top: 1rem">
        <header class="pw-group-head">
          <h2>Update</h2>
        </header>
        <form class="pw-form" [formGroup]="form" (ngSubmit)="save()">
          <div class="pw-inset">
            <label class="pw-field">
              <span>Key</span>
              <input formControlName="key" />
            </label>
            <label class="pw-field">
              <span>JSON value</span>
              <input formControlName="valueJson" />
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
        margin: 0.35rem 0 0;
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
  readonly saving = signal(false);
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    key: ['modules.islamiyyah.enabled', Validators.required],
    valueJson: ['false', Validators.required],
  });

  ngOnInit() {
    this.reload();
  }

  reload() {
    this.http.get<SettingValue[]>(`${API_BASE}/tenant/settings`).subscribe({
      next: (rows) => this.settings.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load settings'),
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
    this.http.put(`${API_BASE}/tenant/settings/${encodeURIComponent(key)}`, { value }).subscribe({
      next: () => {
        this.saving.set(false);
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Save failed');
      },
    });
  }
}
