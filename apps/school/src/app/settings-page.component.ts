import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { IconComponent, ModalComponent, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface ScopeRef {
  id: string;
  name: string;
}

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
  imports: [CommonModule, ReactiveFormsModule, PageHeaderComponent, IconComponent, RouterLink, ModalComponent],
  template: `
    <pw-page-header
      [crumbs]="[
        { label: 'Home', link: '/' },
        { label: 'Settings' }
      ]"
      title="Settings"
      subtitle="Configure and customize your school portal."
    >
      @if (auth.hasPermission('settings.values.update')) {
        <button type="button" class="pw-button pw-button-primary" (click)="openModal('setting')">
          Update setting
        </button>
      }
    </pw-page-header>

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <section class="pw-tiles" aria-label="Settings areas">
      <a class="pw-tile" routerLink="/branches">
        <span class="pw-glyph" aria-hidden="true"><pw-icon name="building" /></span>
        <strong>School Information</strong>
        <p>Profile, campuses, and institutional structure.</p>
        <span class="pw-tile-foot">›</span>
      </a>
      <a class="pw-tile" routerLink="/academics">
        <span class="pw-glyph" aria-hidden="true"><pw-icon name="book" /></span>
        <strong>Academic Structure</strong>
        <p>Sessions, terms, classes, and subjects.</p>
        <span class="pw-tile-foot">›</span>
      </a>
      <a class="pw-tile" routerLink="/staff">
        <span class="pw-glyph" aria-hidden="true"><pw-icon name="people" /></span>
        <strong>Users &amp; Roles</strong>
        <p>Staff accounts, role catalogue, and access.</p>
        <span class="pw-tile-foot">›</span>
      </a>
      <a class="pw-tile" routerLink="/operations" [queryParams]="{ tab: 'attendance' }">
        <span class="pw-glyph" aria-hidden="true"><pw-icon name="card" /></span>
        <strong>Attendance</strong>
        <p>Geofence zones and check-in rules.</p>
        <span class="pw-tile-foot">›</span>
      </a>
      <a class="pw-tile" routerLink="/operations" [queryParams]="{ tab: 'fees' }">
        <span class="pw-glyph" aria-hidden="true"><pw-icon name="chart" /></span>
        <strong>Fees &amp; Payments</strong>
        <p>Fee categories, invoices, and checkout.</p>
        <span class="pw-tile-foot">›</span>
      </a>
      <button type="button" class="pw-tile" (click)="scrollToAdvanced()">
        <span class="pw-glyph" aria-hidden="true"><pw-icon name="monitor" /></span>
        <strong>Portal Customization</strong>
        <p>Module flags, branding keys, and inheritance.</p>
        <span class="pw-tile-foot">›</span>
      </button>
    </section>

    @if (presetKeys().length) {
      <section class="pw-table-section">
        <h2>Common policies</h2>
        <p>Quick-edit high-traffic keys</p>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Key</th><th>Purpose</th><th>Current value</th><th></th></tr></thead>
            <tbody>
              @for (key of presetKeys(); track key) {
                <tr>
                  <td>{{ key }}</td>
                  <td>{{ presetHint(key) }}</td>
                  <td>
                    @if (settingFor(key); as current) {
                      <code class="setting-json">{{ current.value | json }}</code>
                    } @else {
                      <span class="pw-dash">—</span>
                    }
                  </td>
                  <td>
                    <div class="pw-cell-actions">
                      <button type="button" class="pw-button pw-button-secondary" (click)="loadKeyIntoForm(key)">
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    <section class="pw-table-section" id="settings-advanced">
      <h2>Effective keys</h2>
      <p>{{ filteredSettings().length }} of {{ settings().length }} keys</p>
      <div class="pw-filters">
        <label class="pw-search pw-toolbar-grow">
          <pw-icon name="search" />
          <input
            type="search"
            [value]="query()"
            (input)="query.set($any($event.target).value || '')"
            placeholder="Search setting keys..."
            aria-label="Search setting keys"
          />
        </label>
        <select class="pw-filter" [value]="scopeFilter()" (change)="scopeFilter.set($any($event.target).value)">
          <option value="all">All Scopes</option>
          @for (scope of scopeTypeOptions(); track scope) {
            <option [value]="scope">{{ scope }}</option>
          }
        </select>
      </div>
      <div class="pw-table-wrap">
        <table class="pw-table">
          <thead><tr><th>Key</th><th>Scope</th><th>Revision</th><th>Value</th></tr></thead>
          <tbody>
            @for (setting of filteredSettings(); track setting.id) {
              <tr>
                <td>{{ setting.key }}</td>
                <td><span class="pw-pill">{{ setting.scopeType }}</span></td>
                <td>{{ setting.revision }}</td>
                <td><code class="setting-json">{{ setting.value | json }}</code></td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4" class="pw-table-empty">
                  {{ settings().length ? 'No settings match these filters.' : 'No settings loaded.' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    <section class="pw-table-section">
      <header class="pw-table-section-head">
        <div>
          <h2>Passkeys</h2>
          <p>Register a device passkey for passwordless school sign-in.</p>
        </div>
        <div class="pw-cell-actions">
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('passkey')" [disabled]="saving()">
            Add passkey
          </button>
        </div>
      </header>
      <div class="pw-table-wrap">
        <table class="pw-table">
          <thead><tr><th>Nickname</th><th>Device</th><th>Added</th><th>Last used</th><th></th></tr></thead>
          <tbody>
            @for (cred of passkeys(); track cred.id) {
              <tr>
                <td>{{ cred.nickname || 'Passkey' }}</td>
                <td>{{ cred.deviceType || 'device' }}</td>
                <td>{{ cred.createdAt | date: 'mediumDate' }}</td>
                <td>{{ cred.lastUsedAt ? (cred.lastUsedAt | date: 'mediumDate') : '—' }}</td>
                <td>
                  <div class="pw-cell-actions">
                    <button type="button" class="pw-button pw-button-secondary" (click)="removePasskey(cred.id)" [disabled]="saving()">
                      Remove
                    </button>
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="pw-table-empty">No passkeys registered yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    <div class="pw-kv-grid">
      <section class="pw-panel">
        <header class="pw-panel-head">
          <div>
            <h2>Staff MFA</h2>
            <p>Enroll and confirm TOTP for staff accounts.</p>
          </div>
          <button type="button" class="pw-button pw-button-secondary" (click)="openModal('mfa')">
            Configure MFA
          </button>
        </header>
        <div class="pw-kv">
          <div class="pw-kv-row">
            <span>Status</span>
            <strong>{{ mfaSecret() === 'MFA enabled' ? 'Enabled' : mfaSecret() ? 'Enrollment pending' : '—' }}</strong>
          </div>
          @if (mfaSecret() && mfaSecret() !== 'MFA enabled') {
            <div class="pw-kv-row"><span>Secret</span><strong><code class="setting-json">{{ mfaSecret() }}</code></strong></div>
          }
        </div>
      </section>
    </div>

    <pw-modal
      [open]="modal() === 'setting'"
      title="Update setting"
      subtitle="Write a scoped policy value with inheritance."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="form" (ngSubmit)="save()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Key</span>
            <select formControlName="key">
              @for (key of settingKeyOptions(); track key) {
                <option [value]="key">{{ key }}</option>
              }
            </select>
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
          @if (form.controls.scopeType.value === 'branch') {
            <label class="pw-field">
              <span>Branch</span>
              <select formControlName="scopeId">
                <option value="">Select branch</option>
                @for (branch of scopeBranches(); track branch.id) {
                  <option [value]="branch.id">{{ branch.name }}</option>
                }
              </select>
            </label>
          }
          @if (form.controls.scopeType.value === 'section') {
            <label class="pw-field">
              <span>Section</span>
              <select formControlName="scopeId">
                <option value="">Select section</option>
                @for (section of scopeSections(); track section.id) {
                  <option [value]="section.id">{{ section.name }}</option>
                }
              </select>
            </label>
          }
          @if (form.controls.scopeType.value === 'class') {
            <label class="pw-field">
              <span>Class</span>
              <select formControlName="scopeId">
                <option value="">Select class</option>
                @for (klass of scopeClasses(); track klass.id) {
                  <option [value]="klass.id">{{ klass.name }}</option>
                }
              </select>
            </label>
          }
          <label class="pw-field">
            <span>JSON value</span>
            <input formControlName="valueJson" />
          </label>
        </div>
        @if (chain().length) {
          <div class="pw-table-wrap" style="margin: 0 0 16px">
            <table class="pw-table">
              <thead><tr><th>Scope</th><th>Scope id</th><th>Value</th></tr></thead>
              <tbody>
                @for (item of chain(); track item.id) {
                  <tr>
                    <td>{{ item.scopeType }}</td>
                    <td>{{ item.scopeId || '—' }}</td>
                    <td><code class="setting-json">{{ item.value | json }}</code></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="loadChain()">Show chain</button>
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="form.invalid || saving()">
            {{ saving() ? 'Saving…' : 'Save' }}
          </button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'passkey'"
      title="Add passkey"
      subtitle="Register a device passkey for passwordless school sign-in."
      size="sm"
      (closed)="closeModal()"
    >
      <div class="pw-inset">
        <label class="pw-field">
          <span>Nickname (optional)</span>
          <input [value]="passkeyNickname()" (input)="passkeyNickname.set($any($event.target).value)" placeholder="MacBook Touch ID" />
        </label>
      </div>
      <div class="pw-modal-actions">
        <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
        <button type="button" class="pw-button pw-button-primary" (click)="registerPasskey()" [disabled]="saving()">
          {{ saving() ? 'Waiting…' : 'Register' }}
        </button>
      </div>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'mfa'"
      title="Staff MFA"
      subtitle="Enroll TOTP and confirm with a one-time code."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="mfaForm" (ngSubmit)="confirmMfa()">
        <div class="pw-inset">
          <label class="pw-field"><span>TOTP code</span><input formControlName="code" /></label>
        </div>
        @if (mfaSecret()) {
          <pre class="setting-json">{{ mfaSecret() }}</pre>
        }
        <div class="pw-modal-actions">
          <button class="pw-button pw-button-secondary" type="button" (click)="enrollMfa()" [disabled]="saving()">
            Enroll
          </button>
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="mfaForm.invalid || saving()">
            Confirm
          </button>
        </div>
      </form>
    </pw-modal>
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
  readonly passkeys = signal<
    Array<{
      id: string;
      nickname: string | null;
      deviceType: string | null;
      backedUp: boolean;
      createdAt: string;
      lastUsedAt: string | null;
    }>
  >([]);
  readonly passkeyNickname = signal('');
  readonly saving = signal(false);
  readonly error = signal('');
  readonly modal = signal<'setting' | 'passkey' | 'mfa' | null>(null);
  readonly scopeBranches = signal<ScopeRef[]>([]);
  readonly scopeSections = signal<ScopeRef[]>([]);
  readonly scopeClasses = signal<ScopeRef[]>([]);
  readonly query = signal('');
  readonly scopeFilter = signal('all');

  readonly scopeTypeOptions = computed(() =>
    Array.from(new Set(this.settings().map((row) => row.scopeType))).sort(),
  );

  readonly filteredSettings = computed(() => {
    const q = this.query().trim().toLowerCase();
    const scope = this.scopeFilter();
    return this.settings().filter(
      (row) =>
        (scope === 'all' || row.scopeType === scope) && (!q || row.key.toLowerCase().includes(q)),
    );
  });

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
    this.reloadPasskeys();
    this.loadScopeRefs();
    this.form.controls.scopeType.valueChanges.subscribe((scopeType) => {
      if (scopeType === 'tenant') {
        this.form.patchValue({ scopeId: '' });
      }
    });
  }

  settingKeyOptions(): string[] {
    const fromSettings = this.settings().map((row) => row.key);
    return [...new Set([...this.presetKeys(), ...fromSettings])].sort();
  }

  loadScopeRefs() {
    this.http.get<ScopeRef[]>(`${API_BASE}/tenant/branches`).subscribe({
      next: (rows) => this.scopeBranches.set(rows),
      error: () => this.scopeBranches.set([]),
    });
    this.http.get<ScopeRef[]>(`${API_BASE}/tenant/academics/sections`).subscribe({
      next: (rows) => this.scopeSections.set(rows),
      error: () => this.scopeSections.set([]),
    });
    this.http.get<ScopeRef[]>(`${API_BASE}/tenant/academics/classes`).subscribe({
      next: (rows) => this.scopeClasses.set(rows),
      error: () => this.scopeClasses.set([]),
    });
  }

  settingFor(key: string): SettingValue | undefined {
    return this.settings().find((row) => row.key === key);
  }

  scrollToAdvanced() {
    document.getElementById('settings-advanced')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  presetKeys() {
    const known = [
      'modules.islamiyyah.enabled',
      'modules.cbt',
      'modules.lms',
      'attendance.geofence.required',
      'fees.currency',
    ];
    const present = new Set(this.settings().map((row) => row.key));
    return known.filter((key) => present.has(key) || key.startsWith('modules.'));
  }

  presetHint(key: string) {
    if (key.includes('islamiyyah')) {
      return 'Optional Tahfiz / Islamiyyah programme gate';
    }
    if (key.includes('cbt')) {
      return 'Computer-based testing module';
    }
    if (key.includes('lms')) {
      return 'Learning management courses & assignments';
    }
    if (key.includes('geofence')) {
      return 'Require location inside a campus zone';
    }
    if (key.includes('currency')) {
      return 'Default fee currency code';
    }
    return 'Tenant policy key';
  }

  openModal(kind: 'setting' | 'passkey' | 'mfa') {
    this.error.set('');
    this.modal.set(kind);
  }

  closeModal() {
    this.modal.set(null);
  }

  loadKeyIntoForm(key: string) {
    const existing = this.settings().find((row) => row.key === key);
    this.form.patchValue({
      key,
      scopeType: existing?.scopeType || 'tenant',
      scopeId: existing?.scopeId || '',
      valueJson: existing ? JSON.stringify(existing.value) : key.includes('enabled') ? 'true' : 'false',
    });
    this.openModal('setting');
  }

  reload() {
    this.http.get<SettingValue[]>(`${API_BASE}/tenant/settings`).subscribe({
      next: (rows) => this.settings.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load settings'),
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
      this.closeModal();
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

  removePasskey(id: string) {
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
          this.closeModal();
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
          this.closeModal();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message ?? 'MFA confirm failed');
        },
      });
  }
}
