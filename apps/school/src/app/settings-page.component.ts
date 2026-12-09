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
  scopeId: string | null;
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
              <span>Scope type</span>
              <select formControlName="scopeType">
                <option value="tenant">tenant</option>
                <option value="branch">branch</option>
                <option value="section">section</option>
                <option value="class">class</option>
              </select>
            </label>
            <label class="pw-field">
              <span>Scope id (optional)</span>
              <input formControlName="scopeId" placeholder="UUID for non-tenant" />
            </label>
            <label class="pw-field">
              <span>JSON value</span>
              <input formControlName="valueJson" />
            </label>
          </div>
          <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || saving()">
            {{ saving() ? 'Saving…' : 'Save' }}
          </button>
          <button class="pw-button pw-button-secondary pw-button-block" type="button" (click)="loadChain()">
            Show inheritance chain
          </button>
        </form>
        @if (chain().length) {
          <ul class="pw-list">
            @for (item of chain(); track item.id) {
              <li class="pw-row">
                <div class="pw-row-copy">
                  <strong>{{ item.scopeType }}</strong>
                  <span>{{ item.scopeId || '—' }} · {{ item.value | json }}</span>
                </div>
              </li>
            }
          </ul>
        }
      </section>
    }

    <section class="pw-group pw-glass" style="margin-top: 1rem">
      <header class="pw-group-head"><h2>Staff MFA</h2></header>
      <form class="pw-form" [formGroup]="mfaForm" (ngSubmit)="confirmMfa()">
        <div class="pw-inset">
          <label class="pw-field"><span>TOTP code</span><input formControlName="code" /></label>
        </div>
        <button class="pw-button pw-button-secondary" type="button" (click)="enrollMfa()" [disabled]="saving()">
          Enroll
        </button>
        <button class="pw-button pw-button-primary" type="submit" [disabled]="mfaForm.invalid || saving()">
          Confirm
        </button>
      </form>
      @if (mfaSecret()) {
        <pre class="setting-json">{{ mfaSecret() }}</pre>
      }
    </section>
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
  readonly chain = signal<SettingValue[]>([]);
  readonly mfaSecret = signal<string | null>(null);
  readonly saving = signal(false);
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    key: ['modules.islamiyyah.enabled', Validators.required],
    scopeType: ['tenant', Validators.required],
    scopeId: [''],
    valueJson: ['false', Validators.required],
  });

  readonly mfaForm = this.fb.nonNullable.group({
    code: ['', Validators.required],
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

  loadChain() {
    const { key, scopeType, scopeId } = this.form.getRawValue();
    const params: Record<string, string> = { scopeType };
    if (scopeId) {
      params['scopeId'] = scopeId;
    }
    this.http
      .get<SettingValue[]>(`${API_BASE}/tenant/settings/${encodeURIComponent(key)}/chain`, { params })
      .subscribe({
        next: (rows) => this.chain.set(rows),
        error: (err) => this.error.set(err?.error?.message ?? 'Chain load failed'),
      });
  }

  save() {
    if (this.form.invalid) {
      return;
    }
    const { key, valueJson, scopeType, scopeId } = this.form.getRawValue();
    let value: unknown;
    try {
      value = JSON.parse(valueJson);
    } catch {
      this.error.set('Value must be valid JSON');
      return;
    }
    this.saving.set(true);
    this.http
      .put(`${API_BASE}/tenant/settings/${encodeURIComponent(key)}`, {
        value,
        scopeType,
        scopeId: scopeId || null,
      })
      .subscribe({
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

  enrollMfa() {
    this.saving.set(true);
    this.http.post<{ secret: string; otpauthUrl: string }>(`${API_BASE}/tenant/auth/mfa/enroll`, {}).subscribe({
      next: (result) => {
        this.mfaSecret.set(`${result.secret}\n${result.otpauthUrl}`);
        this.saving.set(false);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'MFA enroll failed');
      },
    });
  }

  confirmMfa() {
    if (this.mfaForm.invalid) {
      return;
    }
    this.saving.set(true);
    this.http
      .post(`${API_BASE}/tenant/auth/mfa/confirm`, { code: this.mfaForm.value.code })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.mfaSecret.set('MFA enabled');
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message ?? 'MFA confirm failed');
        },
      });
  }
}
