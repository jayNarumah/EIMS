import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ConfirmService, IconComponent, PageHeaderComponent, SkeletonComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface PasskeyCredential {
  id: string;
  nickname: string | null;
  deviceType: string | null;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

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
  imports: [CommonModule, ReactiveFormsModule, PageHeaderComponent, SkeletonComponent, IconComponent],
  template: `
    <div class="pw-page">
      <pw-page-header
        [crumbs]="[{ label: 'Home', link: '/' }, { label: 'Settings' }]"
        title="Settings"
        subtitle="Typed platform settings with revision history on the server."
      />

      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <div class="pw-filters">
        <label class="pw-search pw-toolbar-grow">
          <pw-icon name="search" />
          <input
            type="search"
            placeholder="Search platform keys..."
            [value]="query()"
            (input)="query.set($any($event.target).value || '')"
            aria-label="Search platform settings"
          />
        </label>
      </div>

      <section class="pw-table-section" [attr.aria-busy]="loading()">
        <h2>Platform keys</h2>
        <p>{{ filteredSettings().length }} of {{ settings().length }} keys</p>
        @if (loading()) {
          <pw-skeleton preset="list" [rows]="4" />
        } @else {
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr><th>Key</th><th>Value</th><th>Revision</th><th>Updated</th></tr>
              </thead>
              <tbody>
                @for (setting of filteredSettings(); track setting.id) {
                  <tr>
                    <td>
                      <div class="pw-cell-stack">
                        <strong>{{ setting.key }}</strong>
                        <span>{{ setting.valueType }}</span>
                      </div>
                    </td>
                    <td><pre class="setting-json">{{ setting.value | json }}</pre></td>
                    <td>{{ setting.revision }}</td>
                    <td>{{ setting.updatedAt | date: 'medium' }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="4" class="pw-table-empty">
                      {{ settings().length ? 'No keys match this search.' : 'No platform settings stored yet.' }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      <div class="pw-kv-grid">
        @if (auth.hasPermission('platform.settings.update')) {
          <section class="pw-panel">
            <header class="pw-panel-head"><h2>Update setting</h2></header>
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
              <div class="pw-panel-actions">
                <button class="pw-button pw-button-primary" type="submit" [disabled]="form.invalid || saving()">
                  {{ saving() ? 'Saving…' : 'Save setting' }}
                </button>
              </div>
            </form>
          </section>
        }

        <section class="pw-panel">
          <header class="pw-panel-head">
            <h2>Platform MFA</h2>
            <p>Enroll TOTP for your platform account (required when auth.mfa.required is enabled).</p>
          </header>
          <form class="pw-form" [formGroup]="mfaForm" (ngSubmit)="confirmMfa()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>TOTP code</span>
                <input formControlName="code" inputmode="numeric" autocomplete="one-time-code" />
              </label>
            </div>
            @if (mfaQrDataUrl()) {
              <div class="pw-inset" style="text-align:center">
                <img [src]="mfaQrDataUrl()!" alt="Scan with authenticator app" width="200" height="200" />
                <p class="pw-muted">Scan this QR, then enter a TOTP code to confirm.</p>
              </div>
            }
            <div class="pw-panel-actions">
              <button class="pw-button pw-button-secondary" type="button" (click)="enrollMfa()" [disabled]="saving()">
                Enroll
              </button>
              <button class="pw-button pw-button-primary" type="submit" [disabled]="mfaForm.invalid || saving()">
                Confirm
              </button>
            </div>
          </form>
        </section>

        <section class="pw-panel">
          <header class="pw-panel-head">
            <h2>Passkeys</h2>
            <p>Register a device passkey for passwordless landlord sign-in.</p>
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Passkey</th><th>Added</th><th>Last used</th><th></th></tr></thead>
              <tbody>
                @for (cred of passkeys(); track cred.id) {
                  <tr>
                    <td>
                      <div class="pw-cell-stack">
                        <strong>{{ cred.nickname || 'Passkey' }}</strong>
                        <span>{{ cred.deviceType || 'device' }}{{ cred.backedUp ? ' · backed up' : '' }}</span>
                      </div>
                    </td>
                    <td>{{ cred.createdAt | date: 'mediumDate' }}</td>
                    <td>{{ cred.lastUsedAt ? (cred.lastUsedAt | date: 'mediumDate') : '—' }}</td>
                    <td>
                      <div class="pw-cell-actions">
                        <button type="button" class="pw-button pw-button-secondary row-action" (click)="removePasskey(cred.id)" [disabled]="saving()">
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No passkeys registered yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
          <div class="pw-inset passkey-add">
            <label class="pw-field">
              <span>Nickname (optional)</span>
              <input [value]="passkeyNickname()" (input)="passkeyNickname.set($any($event.target).value)" placeholder="MacBook Touch ID" />
            </label>
          </div>
          <div class="pw-panel-actions">
            <button type="button" class="pw-button pw-button-primary" (click)="registerPasskey()" [disabled]="saving()">
              {{ saving() ? 'Waiting…' : 'Add passkey' }}
            </button>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [
    `
      .setting-json {
        margin: 0;
        white-space: pre-wrap;
        word-break: break-word;
        font-size: 12px;
        color: var(--pw-secondary);
      }
      .row-action {
        height: 30px;
        margin-top: 0;
        padding: 0 10px;
        font-size: 12px;
      }
      .passkey-add {
        margin-top: 12px;
      }
    `,
  ],
})
export class SettingsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);

  readonly settings = signal<SettingValue[]>([]);
  readonly passkeys = signal<PasskeyCredential[]>([]);
  readonly passkeyNickname = signal('');
  readonly loading = signal(true);
  readonly query = signal('');
  readonly filteredSettings = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) {
      return this.settings();
    }
    return this.settings().filter((setting) => setting.key.toLowerCase().includes(q));
  });
  readonly saving = signal(false);
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    key: ['platform.support.email', Validators.required],
    valueJson: ['"support@plentywise.local"', Validators.required],
  });

  readonly mfaForm = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });
  readonly mfaQrDataUrl = signal<string | null>(null);

  ngOnInit() {
    this.reload();
    this.reloadPasskeys();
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

  reloadPasskeys() {
    this.auth.listPasskeys().subscribe({
      next: (rows) => this.passkeys.set(rows),
      error: () => this.passkeys.set([]),
    });
  }

  async registerPasskey() {
    this.saving.set(true);
    this.error.set('');
    try {
      await this.auth.registerPasskey(this.passkeyNickname() || undefined);
      this.passkeyNickname.set('');
      this.reloadPasskeys();
    } catch (err: unknown) {
      const httpErr = err as { error?: { message?: string }; message?: string; name?: string };
      this.error.set(
        httpErr?.name === 'NotAllowedError'
          ? 'Passkey registration was cancelled'
          : (httpErr?.error?.message ?? httpErr?.message ?? 'Passkey registration failed'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  async removePasskey(id: string) {
    const ok = await this.confirm.ask({
      title: 'Remove passkey?',
      message: 'This device will no longer be able to sign in with that passkey.',
      confirmLabel: 'Remove passkey',
      tone: 'danger',
    });
    if (!ok) {
      return;
    }
    this.saving.set(true);
    this.auth.removePasskey(id).subscribe({
      next: () => {
        this.saving.set(false);
        this.reloadPasskeys();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed to remove passkey');
      },
    });
  }

  enrollMfa() {
    this.saving.set(true);
    this.http.post<{ otpauthUrl: string; qrDataUrl: string }>(`${API_BASE}/platform/auth/mfa/enroll`, {}).subscribe({
      next: (result) => {
        this.mfaQrDataUrl.set(result.qrDataUrl);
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
      .post(`${API_BASE}/platform/auth/mfa/confirm`, { code: this.mfaForm.value.code })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.mfaQrDataUrl.set(null);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message ?? 'MFA confirm failed');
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
