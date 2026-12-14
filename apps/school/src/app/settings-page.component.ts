import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import {
  BrandingService,
  ConfirmService,
  IconComponent,
  ModalComponent,
  PageHeaderComponent,
  type TenantBrandTheme,
} from '@plentywise/ui';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { TenantBrandingLoader } from './tenant-branding.loader';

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

type ThemeColorKey = Exclude<keyof TenantBrandTheme, 'green'>;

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
      subtitle="Brand the portal, tune letters, and manage school policies."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="pw-banner" role="status">{{ notice() }}</p>
    }

    <nav class="pw-tabs pw-settings-tabs" aria-label="Settings sections">
      <button type="button" class="pw-tab" (click)="scrollToId('settings-branding')">Branding</button>
      <button type="button" class="pw-tab" (click)="scrollToId('settings-documents')">Letters</button>
      <button type="button" class="pw-tab" (click)="scrollToId('settings-policies')">Policies</button>
      <button type="button" class="pw-tab" (click)="scrollToId('settings-advanced')">Keys</button>
      <button type="button" class="pw-tab" (click)="scrollToId('settings-security')">Security</button>
      @if (auth.hasPermission('settings.values.update')) {
        <button type="button" class="pw-tab pw-tab-muted" (click)="openModal('setting')">Advanced key</button>
      }
    </nav>

    <section class="pw-settings-hub" aria-label="Related areas">
      <a class="pw-settings-hub-link" routerLink="/branches">School information</a>
      <a class="pw-settings-hub-link" routerLink="/academics">Academic structure</a>
      <a class="pw-settings-hub-link" routerLink="/staff">Users &amp; roles</a>
      <a class="pw-settings-hub-link" routerLink="/fees">Fees &amp; payments</a>
      <a class="pw-settings-hub-link" routerLink="/attendance">Attendance</a>
    </section>

    <section class="pw-settings-section" id="settings-branding">
      <header class="pw-section-head">
        <div>
          <h2>Branding</h2>
          <p>Names, logos, and light-mode colours for login, email, sidebar, and the school shell. Dark mode stays on the generic platform theme.</p>
        </div>
        @if (auth.hasPermission('settings.values.update')) {
          <button
            type="button"
            class="pw-button pw-button-primary"
            (click)="saveBranding()"
            [disabled]="brandingForm.invalid || brandingSaving()"
          >
            {{ brandingSaving() ? 'Saving…' : 'Save Branding' }}
          </button>
        }
      </header>
      <article class="pw-panel pw-branding-panel">
        <form class="pw-branding-layout" [formGroup]="brandingForm">
          <div class="pw-branding-fields">
            <div class="pw-branding-name-grid">
              <label class="pw-field">
                <span>Display Name</span>
                <input formControlName="displayName" placeholder="Mariner Private School, Gusau" />
              </label>
              <label class="pw-field">
                <span>Short Name</span>
                <input formControlName="shortName" placeholder="MPSG" maxlength="48" />
              </label>
            </div>
            <div class="pw-logo-uploads">
              <div class="pw-logo-upload">
                <span class="pw-logo-upload-label">Logo mark</span>
                <p class="pw-logo-upload-hint">Square mark for the sidebar and preloader.</p>
                <div class="pw-logo-upload-row">
                  <div class="pw-logo-preview" aria-hidden="true">
                    @if (brandingForm.controls.logoMarkUrl.value; as mark) {
                      <img [src]="mark" alt="" (error)="onPreviewImgError($event)" />
                    } @else {
                      <span>No mark</span>
                    }
                  </div>
                  <div class="pw-logo-upload-actions">
                    <label class="pw-button pw-button-secondary pw-file-btn">
                      {{ logoMarkUploading() ? 'Uploading…' : 'Upload mark' }}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                        [disabled]="!auth.hasPermission('settings.values.update') || logoMarkUploading()"
                        (change)="onLogoUpload('mark', $event)"
                      />
                    </label>
                    @if (brandingForm.controls.logoMarkUrl.value) {
                      <button
                        type="button"
                        class="pw-button pw-button-ghost"
                        [disabled]="!auth.hasPermission('settings.values.update')"
                        (click)="clearLogo('mark')"
                      >
                        Remove
                      </button>
                    }
                  </div>
                </div>
              </div>
              <div class="pw-logo-upload">
                <span class="pw-logo-upload-label">Wide logo</span>
                <p class="pw-logo-upload-hint">Used on the login card.</p>
                <div class="pw-logo-upload-row">
                  <div class="pw-logo-preview is-wide" aria-hidden="true">
                    @if (brandingForm.controls.logoUrl.value; as logo) {
                      <img [src]="logo" alt="" (error)="onPreviewImgError($event)" />
                    } @else {
                      <span>No logo</span>
                    }
                  </div>
                  <div class="pw-logo-upload-actions">
                    <label class="pw-button pw-button-secondary pw-file-btn">
                      {{ logoUploading() ? 'Uploading…' : 'Upload logo' }}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                        [disabled]="!auth.hasPermission('settings.values.update') || logoUploading()"
                        (change)="onLogoUpload('logo', $event)"
                      />
                    </label>
                    @if (brandingForm.controls.logoUrl.value) {
                      <button
                        type="button"
                        class="pw-button pw-button-ghost"
                        [disabled]="!auth.hasPermission('settings.values.update')"
                        (click)="clearLogo('logo')"
                      >
                        Remove
                      </button>
                    }
                  </div>
                </div>
              </div>
            </div>
            <fieldset class="pw-theme-fieldset">
              <legend>Theme Colours</legend>
              <div class="pw-theme-colors">
                @for (slot of themeColorSlots; track slot.key) {
                  <label class="pw-color-chip">
                    <span
                      class="pw-color-chip-swatch"
                      [style.background]="brandingForm.controls[slot.key].value"
                    >
                      <input
                        type="color"
                        [value]="brandingForm.controls[slot.key].value"
                        (input)="onThemeColorPick(slot.key, $event)"
                        [attr.aria-label]="slot.label + ' picker'"
                      />
                    </span>
                    <span class="pw-color-chip-meta">
                      <strong>{{ slot.label }}</strong>
                      <input
                        type="text"
                        [formControlName]="slot.key"
                        (input)="onThemeColorHex(slot.key, $event)"
                        spellcheck="false"
                        class="pw-hex-input"
                      />
                    </span>
                  </label>
                }
              </div>
            </fieldset>
          </div>

          <aside class="pw-branding-preview" aria-label="Colour preview">
            <div class="pw-preview-head">
              <p class="pw-branding-preview-label">Colour Preview</p>
              <span class="pw-preview-live">Live</span>
            </div>

            <div class="pw-chrome-shell" aria-hidden="true">
              <div class="pw-chrome-nav" [style.background]="brandingPreview().deepGreen">
                <div class="pw-chrome-brand">
                  @if (brandingForm.controls.logoMarkUrl.value; as mark) {
                    <img [src]="mark" alt="" (error)="onPreviewImgError($event)" />
                  } @else {
                    <span class="pw-chrome-mark-fallback" [style.background]="brandingPreview().gold"></span>
                  }
                  <strong>{{ brandingPreview().shortName || 'School' }}</strong>
                </div>
                <div class="pw-chrome-nav-item is-active" [style.background]="brandingPreview().primary">Home</div>
                <div class="pw-chrome-nav-item">Learning</div>
                <div class="pw-chrome-nav-item">Fees</div>
              </div>
              <div class="pw-chrome-main" [style.background]="brandingPreview().light">
                <div class="pw-chrome-topbar">
                  <span [style.color]="brandingPreview().secondary">Dashboard</span>
                  <span class="pw-chrome-pill" [style.background]="brandingPreview().soft" [style.color]="brandingPreview().primary">
                    Active term
                  </span>
                </div>
                <div class="pw-chrome-cards">
                  <div class="pw-chrome-card">
                    <small [style.color]="brandingPreview().secondary">Enrolment</small>
                    <strong [style.color]="brandingPreview().secondary">1,248</strong>
                  </div>
                  <div class="pw-chrome-card">
                    <small [style.color]="brandingPreview().secondary">Fees due</small>
                    <strong [style.color]="brandingPreview().warning">₦2.4m</strong>
                  </div>
                </div>
                <div class="pw-chrome-actions">
                  <span class="pw-chrome-btn" [style.background]="brandingPreview().primary">Primary</span>
                  <span
                    class="pw-chrome-btn is-ghost"
                    [style.color]="brandingPreview().secondary"
                    [style.borderColor]="brandingPreview().secondary"
                  >Secondary</span>
                  <span class="pw-chrome-btn" [style.background]="brandingPreview().danger">Danger</span>
                </div>
              </div>
            </div>

            <div class="pw-branding-swatches">
              @for (slot of themeColorSlots; track slot.key) {
                <div class="pw-branding-swatch-item">
                  <span class="pw-branding-swatch" [style.background]="brandingPreview()[slot.key]"></span>
                  <em>{{ slot.label }}</em>
                  <code>{{ brandingPreview()[slot.key] }}</code>
                </div>
              }
            </div>
            <p class="pw-branding-preview-hint">
              Colours apply live to the portal chrome. Save branding to persist.
            </p>
          </aside>
        </form>
      </article>
    </section>

    <section class="pw-settings-section" id="settings-documents">
      <header class="pw-section-head">
        <div>
          <h2>Letters, Receipts &amp; Invoices</h2>
          <p>Stationery templates with a live paper preview for each document type.</p>
        </div>
        <div class="pw-doc-tabs" role="tablist" aria-label="Document preview type">
          <button
            type="button"
            role="tab"
            class="pw-doc-tab"
            [class.is-active]="docPreviewKind() === 'letter'"
            [attr.aria-selected]="docPreviewKind() === 'letter'"
            (click)="refreshDocumentPreview('letter')"
          >
            Letter
          </button>
          <button
            type="button"
            role="tab"
            class="pw-doc-tab"
            [class.is-active]="docPreviewKind() === 'receipt'"
            [attr.aria-selected]="docPreviewKind() === 'receipt'"
            (click)="refreshDocumentPreview('receipt')"
          >
            Receipt
          </button>
          <button
            type="button"
            role="tab"
            class="pw-doc-tab"
            [class.is-active]="docPreviewKind() === 'invoice'"
            [attr.aria-selected]="docPreviewKind() === 'invoice'"
            (click)="refreshDocumentPreview('invoice')"
          >
            Invoice
          </button>
        </div>
      </header>
      <div class="pw-doc-layout">
        <article class="pw-panel">
          <form class="pw-form" [formGroup]="brandingForm">
            <label class="pw-field">
              <span>Letter Header Template</span>
              <textarea formControlName="letterHeader" rows="5"></textarea>
              <span class="pw-field-hint">{{ letterTokenHint }}</span>
            </label>
            <label class="pw-field">
              <span>Letter Footer</span>
              <input formControlName="letterFooter" />
            </label>
            <div class="pw-branding-name-grid">
              <label class="pw-field">
                <span>Receipt Title</span>
                <input formControlName="receiptTitle" />
              </label>
              <label class="pw-field">
                <span>Invoice Title</span>
                <input formControlName="invoiceTitle" />
              </label>
            </div>
            <div class="pw-check-row">
              <label class="pw-check">
                <input type="checkbox" formControlName="showQrOnLetters" />
                <span>QR on letters</span>
              </label>
              <label class="pw-check">
                <input type="checkbox" formControlName="showQrOnReceipts" />
                <span>QR on receipts</span>
              </label>
              <label class="pw-check">
                <input type="checkbox" formControlName="showQrOnInvoices" />
                <span>QR on invoices</span>
              </label>
            </div>
          </form>
        </article>

        <aside class="pw-doc-stage" aria-label="Document preview">
          <div class="pw-preview-head">
            <p class="pw-branding-preview-label">
              {{ docPreviewKind() === 'letter' ? 'Letter Preview' : docPreviewKind() === 'receipt' ? 'Receipt Preview' : 'Invoice Preview' }}
            </p>
            @if (docPreviewBusy()) {
              <span class="pw-preview-live is-busy">Updating</span>
            }
          </div>

          <div
            class="pw-letter-sheet"
            [attr.data-kind]="docPreviewKind()"
            [style.--letter-primary]="brandingPreview().primary"
            [style.--letter-deep]="brandingPreview().deepGreen"
            [style.--letter-gold]="brandingPreview().gold"
            [style.--letter-soft]="brandingPreview().soft"
          >
            <header class="pw-letter-head">
              <div class="pw-letter-brand">
                @if (brandingForm.controls.logoMarkUrl.value; as mark) {
                  <img [src]="mark" alt="" class="pw-letter-mark" (error)="onPreviewImgError($event)" />
                }
                <div>
                  <strong>{{ brandingForm.controls.displayName.value || 'School Name' }}</strong>
                  <span>{{ brandingPreview().shortName || 'School' }}</span>
                </div>
              </div>
              <div class="pw-letter-rule" aria-hidden="true"></div>
              <pre class="pw-letter-address">{{ letterHeaderPreview() }}</pre>
            </header>

            <div class="pw-letter-meta">
              <span>{{ todayLetterDate }}</span>
              <span>Ref: {{ docPreview()?.kind === 'letter' ? 'ADM/2026/0142' : docPreview()?.kind === 'receipt' ? 'RCPT-88421' : 'INV-55201' }}</span>
            </div>

            @if (docPreview(); as preview) {
              <h3 class="pw-letter-title">{{ preview.title }}</h3>
              @if (docPreviewKind() === 'letter') {
                <p class="pw-letter-salutation">Dear Parent / Guardian,</p>
              }
              <p class="pw-letter-body">{{ preview.body }}</p>
              @if (docPreviewKind() === 'letter') {
                <p class="pw-letter-body">
                  Kindly keep this letter for your records. Present the QR code below when verifying authenticity at the school office.
                </p>
              }
              @if (preview.amountMinor != null) {
                <p class="pw-doc-amount">₦{{ (preview.amountMinor / 100) | number: '1.2-2' }}</p>
              }
              @if (docPreviewKind() === 'letter') {
                <div class="pw-letter-sign">
                  <span>Yours faithfully,</span>
                  <strong>Registrar</strong>
                  <em>{{ brandingForm.controls.displayName.value || 'School Administration' }}</em>
                </div>
              }
              <footer class="pw-letter-foot">
                <span>{{ preview.footer }}</span>
                @if (preview.qrDataUrl) {
                  <img [src]="preview.qrDataUrl" alt="Document QR code" width="88" height="88" />
                } @else {
                  <span class="pw-hint">QR hidden for this document type</span>
                }
              </footer>
            } @else {
              <p class="pw-hint">Edit the templates to generate a live preview.</p>
            }
          </div>
        </aside>
      </div>
    </section>

    @if (presetKeys().length) {
      <section class="pw-settings-section" id="settings-policies">
        <header class="pw-section-head">
          <div>
            <h2>Policies</h2>
            <p>Quick-edit module flags, attendance, fees, and admissions keys.</p>
          </div>
        </header>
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

    <section class="pw-settings-section" id="settings-inheritance">
      <header class="pw-section-head">
        <div>
          <h2>Inheritance chain</h2>
          <p>SET-01b — resolve school → branch → section → class → programme → user for a key.</p>
        </div>
      </header>
      <div class="pw-form-panel">
        <div class="pw-form-grid">
          <label class="pw-field">
            <span>Setting key</span>
            <input [value]="inheritanceKey()" (input)="inheritanceKey.set($any($event.target).value)" list="pw-inheritance-keys" />
            <datalist id="pw-inheritance-keys">
              @for (key of presetKeys(); track key) {
                <option [value]="key"></option>
              }
            </datalist>
          </label>
          <label class="pw-field">
            <span>Target scope</span>
            <select [value]="inheritanceScopeType()" (change)="onInheritanceScopeType($any($event.target).value)">
              <option value="tenant">School (tenant)</option>
              <option value="branch">Branch</option>
              <option value="section">Section</option>
              <option value="class">Class</option>
              <option value="programme">Programme</option>
              <option value="user">User</option>
            </select>
          </label>
          @if (inheritanceScopeType() === 'programme') {
            <label class="pw-field">
              <span>Programme scope id</span>
              <input
                [value]="inheritanceScopeId()"
                (input)="inheritanceScopeId.set($any($event.target).value)"
                placeholder="UUID of programme scope"
              />
            </label>
          } @else if (inheritanceScopeType() === 'user') {
            <label class="pw-field">
              <span>User scope id</span>
              <input
                [value]="inheritanceScopeId()"
                (input)="inheritanceScopeId.set($any($event.target).value)"
                placeholder="UUID of staff or user scope"
              />
            </label>
          } @else if (inheritanceScopeType() !== 'tenant') {
            <label class="pw-field">
              <span>Scope record</span>
              <select [value]="inheritanceScopeId()" (change)="inheritanceScopeId.set($any($event.target).value)">
                <option value="">Select…</option>
                @for (row of inheritanceScopeOptions(); track row.id) {
                  <option [value]="row.id">{{ row.name }}</option>
                }
              </select>
            </label>
          }
        </div>
        <div class="pw-cell-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="loadInheritanceChain()" [disabled]="!inheritanceKey().trim()">
            Resolve chain
          </button>
        </div>
        @if (inheritanceChain().length) {
          <div class="pw-table-wrap" style="margin-top: 1rem">
            <table class="pw-table">
              <thead><tr><th>Scope</th><th>Revision</th><th>Value</th></tr></thead>
              <tbody>
                @for (row of inheritanceChain(); track row.id) {
                  <tr>
                    <td>{{ scopeTypeLabel(row.scopeType) }}</td>
                    <td>{{ row.revision }}</td>
                    <td><code class="setting-json">{{ row.value | json }}</code></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </section>

    <section class="pw-settings-section" id="settings-advanced">
      <header class="pw-section-head">
        <div>
          <h2>Effective keys</h2>
          <p>{{ filteredSettings().length }} of {{ settings().length }} keys — full inheritance view.</p>
        </div>
      </header>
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
            <option [value]="scope">{{ scopeTypeLabel(scope) }}</option>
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
                <td><span class="pw-pill">{{ scopeTypeLabel(setting.scopeType) }}</span></td>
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

    <section class="pw-settings-section" id="settings-security">
      <header class="pw-section-head">
        <div>
          <h2>Security</h2>
          <p>Passkeys and staff multi-factor authentication.</p>
        </div>
      </header>
      <article class="pw-panel pw-security-panel">
      <header class="pw-panel-head">
        <div>
          <h3>Passkeys</h3>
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
      </article>

      <article class="pw-panel pw-security-panel">
        <header class="pw-panel-head">
          <div>
            <h3>Staff MFA</h3>
            <p>Enroll and confirm TOTP for staff accounts.</p>
          </div>
          <button type="button" class="pw-button pw-button-secondary" (click)="openModal('mfa')">
            Configure MFA
          </button>
        </header>
        <div class="pw-kv">
          <div class="pw-kv-row">
            <span>Status</span>
            <strong>{{ mfaStatus() === 'enabled' ? 'Enabled' : mfaStatus() === 'pending' ? 'Enrollment pending' : '—' }}</strong>
          </div>
          @if (mfaQrDataUrl()) {
            <div class="pw-kv-row"><span>Scan QR</span><strong><img [src]="mfaQrDataUrl()!" alt="MFA enrollment QR" width="160" height="160" /></strong></div>
          }
        </div>
      </article>
    </section>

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
              <option value="tenant">School</option>
              <option value="branch">Branch</option>
              <option value="section">Section</option>
              <option value="class">Class</option>
              <option value="programme">Programme</option>
              <option value="user">User</option>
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
          @if (form.controls.scopeType.value === 'programme') {
            <label class="pw-field">
              <span>Programme scope id</span>
              <input formControlName="scopeId" placeholder="UUID of programme scope" />
            </label>
          }
          @if (form.controls.scopeType.value === 'user') {
            <label class="pw-field">
              <span>User scope id</span>
              <input formControlName="scopeId" placeholder="UUID of staff or user scope" />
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
              <thead><tr><th>Scope type</th><th>Scope</th><th>Value</th></tr></thead>
              <tbody>
                @for (item of chain(); track item.id) {
                  <tr>
                    <td><span class="pw-pill">{{ scopeTypeLabel(item.scopeType) }}</span></td>
                    <td>{{ scopeLabel(item.scopeType, item.scopeId) }}</td>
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
        @if (mfaQrDataUrl()) {
          <div class="pw-inset" style="text-align:center">
            <img [src]="mfaQrDataUrl()!" alt="Scan with authenticator app" width="200" height="200" />
            <p class="pw-muted">Scan this QR with your authenticator app, then enter a code to confirm.</p>
          </div>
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

      .pw-settings-tabs {
        margin-bottom: 14px;
      }

      .pw-settings-tabs .pw-tab-muted {
        margin-left: auto;
        opacity: 0.85;
      }

      .pw-settings-hub {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin: 0 0 1.5rem;
        padding: 12px 14px;
        border-radius: 14px;
        border: 1px solid color-mix(in srgb, var(--pw-border, #e2e5ea) 90%, transparent);
        background: color-mix(in srgb, var(--pw-fill, #f5f6f8) 70%, transparent);
      }

      .pw-settings-hub-link {
        display: inline-flex;
        align-items: center;
        padding: 7px 12px;
        border-radius: 999px;
        border: 1px solid var(--pw-border, #e2e5ea);
        background: var(--pw-surface, #fff);
        color: var(--pw-ink, #1e293b);
        text-decoration: none;
        font-size: 0.8125rem;
        font-weight: 600;
      }

      .pw-settings-hub-link:hover {
        border-color: color-mix(in srgb, var(--pw-accent) 40%, var(--pw-border, #e2e5ea));
        color: var(--pw-accent-deep, var(--pw-accent));
      }

      .pw-settings-jump {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
        margin: 0 0 1.25rem;
      }

      .pw-jump {
        border: 1px solid var(--pw-border, #e2e5ea);
        background: var(--pw-surface, #fff);
        color: var(--pw-secondary);
        border-radius: 999px;
        padding: 0.35rem 0.85rem;
        font: inherit;
        font-size: 0.8125rem;
        font-weight: 600;
        cursor: pointer;
      }

      .pw-jump:hover {
        border-color: color-mix(in srgb, var(--pw-accent) 35%, var(--pw-border, #e2e5ea));
        color: var(--pw-ink, #1e293b);
      }

      .pw-settings-section {
        margin-top: 2rem;
      }

      .pw-section-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px 16px;
        margin-bottom: 14px;
      }

      .pw-section-head h2 {
        margin: 0 0 4px;
        font-size: 1.125rem;
        font-weight: 600;
        letter-spacing: -0.01em;
      }

      .pw-section-head p {
        margin: 0;
        font-size: 0.875rem;
        color: var(--pw-secondary);
        max-width: 42rem;
      }

      .pw-panel-head h3 {
        margin: 0 0 4px;
        font-size: 1rem;
        font-weight: 600;
      }

      .pw-branding-panel {
        padding: 1.35rem 1.45rem;
      }

      .pw-branding-layout {
        display: grid;
        grid-template-columns: minmax(0, 1.05fr) minmax(280px, 360px);
        gap: 1.5rem 1.85rem;
        align-items: start;
      }

      @media (max-width: 980px) {
        .pw-branding-layout {
          grid-template-columns: 1fr;
        }
      }

      .pw-branding-fields {
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
      }

      .pw-logo-uploads {
        display: grid;
        gap: 1rem;
      }

      .pw-logo-upload {
        display: grid;
        gap: 0.45rem;
        padding: 0.85rem 0 0;
        border-top: 1px solid var(--pw-border, #e2e5ea);
      }

      .pw-logo-upload:first-child {
        border-top: 0;
        padding-top: 0;
      }

      .pw-logo-upload-label {
        font-size: 0.8125rem;
        font-weight: 600;
        color: var(--pw-ink, #1e293b);
      }

      .pw-logo-upload-hint {
        margin: 0;
        font-size: 0.8125rem;
        color: var(--pw-secondary);
      }

      .pw-logo-upload-row {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        align-items: center;
      }

      .pw-logo-preview {
        width: 64px;
        height: 64px;
        border-radius: 14px;
        border: 1px solid var(--pw-border, #e2e5ea);
        background: color-mix(in srgb, var(--pw-fill, #f5f6f8) 80%, #fff);
        display: grid;
        place-items: center;
        overflow: hidden;
        color: var(--pw-secondary);
        font-size: 11px;
      }

      .pw-logo-preview.is-wide {
        width: 140px;
        height: 56px;
        border-radius: 12px;
      }

      .pw-logo-preview img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }

      .pw-logo-upload-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }

      .pw-file-btn {
        position: relative;
        overflow: hidden;
        cursor: pointer;
      }

      .pw-file-btn input[type='file'] {
        position: absolute;
        inset: 0;
        opacity: 0;
        cursor: pointer;
      }

      .pw-branding-name-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.4fr) minmax(0, 0.8fr);
        gap: 0.75rem 1rem;
      }

      @media (max-width: 640px) {
        .pw-branding-name-grid {
          grid-template-columns: 1fr;
        }
      }

      .pw-theme-fieldset {
        margin: 0.35rem 0 0;
        padding: 0.85rem 0 0;
        border: 0;
        border-top: 1px solid var(--pw-border, #e2e5ea);
      }

      .pw-theme-fieldset legend {
        padding: 0 0 0.65rem;
        font-size: 0.8125rem;
        font-weight: 600;
        color: var(--pw-secondary);
      }

      .pw-theme-colors {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.55rem 0.75rem;
      }

      @media (max-width: 560px) {
        .pw-theme-colors {
          grid-template-columns: 1fr;
        }
      }

      .pw-color-chip {
        display: grid;
        grid-template-columns: 2.75rem minmax(0, 1fr);
        gap: 0.55rem;
        align-items: center;
        margin: 0;
        padding: 0.45rem;
        border: 1px solid var(--pw-border, #e2e5ea);
        border-radius: 10px;
        background: var(--pw-surface, #fff);
        cursor: pointer;
      }

      .pw-color-chip-swatch {
        position: relative;
        width: 2.75rem;
        height: 2.75rem;
        border-radius: 8px;
        border: 1px solid rgba(0, 0, 0, 0.08);
        overflow: hidden;
        box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35);
      }

      .pw-color-chip-swatch input[type='color'] {
        position: absolute;
        inset: -20%;
        width: 140%;
        height: 140%;
        border: 0;
        padding: 0;
        cursor: pointer;
        opacity: 0;
      }

      .pw-color-chip-meta {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        min-width: 0;
      }

      .pw-color-chip-meta strong {
        font-size: 0.78rem;
        font-weight: 600;
        color: var(--pw-ink, #1e293b);
      }

      .pw-hex-input {
        width: 100%;
        border: 0;
        background: transparent;
        padding: 0;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.75rem;
        color: var(--pw-secondary);
      }

      .pw-hex-input:focus {
        outline: none;
        color: var(--pw-ink, #1e293b);
      }

      .pw-branding-preview,
      .pw-doc-stage {
        padding: 1rem;
        border-radius: 12px;
        border: 1px solid var(--pw-border, #e2e5ea);
        background:
          linear-gradient(180deg, color-mix(in srgb, var(--pw-accent-soft, #e8f5ee) 40%, #fff) 0%, #f7f8fa 100%);
      }

      .pw-preview-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
        margin-bottom: 0.75rem;
      }

      .pw-branding-preview-label {
        margin: 0;
        font-size: 0.72rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--pw-secondary);
      }

      .pw-preview-live {
        font-size: 0.68rem;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--pw-accent-deep, var(--pw-accent));
        background: color-mix(in srgb, var(--pw-accent-soft, #e8f5ee) 80%, #fff);
        border-radius: 999px;
        padding: 0.2rem 0.55rem;
      }

      .pw-preview-live.is-busy {
        color: var(--pw-secondary);
        background: #eef1f4;
      }

      .pw-chrome-shell {
        display: grid;
        grid-template-columns: 92px minmax(0, 1fr);
        min-height: 168px;
        border-radius: 10px;
        overflow: hidden;
        border: 1px solid rgba(15, 23, 42, 0.08);
        box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08);
        background: #fff;
      }

      .pw-chrome-nav {
        padding: 0.65rem 0.45rem;
        color: #fff;
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
      }

      .pw-chrome-brand {
        display: flex;
        align-items: center;
        gap: 0.35rem;
        margin-bottom: 0.35rem;
        padding: 0 0.2rem;
      }

      .pw-chrome-brand img,
      .pw-chrome-mark-fallback {
        width: 1.35rem;
        height: 1.35rem;
        border-radius: 4px;
        object-fit: contain;
        background: rgba(255, 255, 255, 0.95);
        flex: 0 0 auto;
      }

      .pw-chrome-brand strong {
        font-size: 0.68rem;
        font-weight: 700;
        line-height: 1.1;
      }

      .pw-chrome-nav-item {
        font-size: 0.62rem;
        font-weight: 600;
        padding: 0.35rem 0.4rem;
        border-radius: 6px;
        opacity: 0.78;
      }

      .pw-chrome-nav-item.is-active {
        opacity: 1;
      }

      .pw-chrome-main {
        padding: 0.65rem 0.7rem 0.75rem;
        display: flex;
        flex-direction: column;
        gap: 0.55rem;
      }

      .pw-chrome-topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        font-size: 0.72rem;
        font-weight: 700;
      }

      .pw-chrome-pill {
        font-size: 0.62rem;
        font-weight: 700;
        border-radius: 999px;
        padding: 0.18rem 0.45rem;
      }

      .pw-chrome-cards {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.4rem;
      }

      .pw-chrome-card {
        background: #fff;
        border: 1px solid rgba(15, 23, 42, 0.06);
        border-radius: 8px;
        padding: 0.45rem 0.5rem;
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
      }

      .pw-chrome-card small {
        font-size: 0.58rem;
        font-weight: 600;
      }

      .pw-chrome-card strong {
        font-size: 0.85rem;
      }

      .pw-chrome-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.3rem;
        margin-top: auto;
      }

      .pw-chrome-btn {
        font-size: 0.58rem;
        font-weight: 700;
        color: #fff;
        border-radius: 5px;
        padding: 0.28rem 0.45rem;
      }

      .pw-chrome-btn.is-ghost {
        background: transparent;
        border: 1px solid currentColor;
      }

      .pw-branding-swatches {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.45rem;
        margin-top: 0.85rem;
      }

      @media (max-width: 420px) {
        .pw-branding-swatches {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      .pw-branding-swatch-item {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        min-width: 0;
      }

      .pw-branding-swatch {
        height: 1.35rem;
        border-radius: 5px;
        border: 1px solid rgba(0, 0, 0, 0.08);
      }

      .pw-branding-swatch-item em {
        font-style: normal;
        font-size: 0.62rem;
        font-weight: 600;
        color: var(--pw-ink, #1e293b);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .pw-branding-swatch-item code {
        font-size: 0.58rem;
        color: var(--pw-secondary);
      }

      .pw-branding-preview-hint {
        margin: 0.75rem 0 0;
        font-size: 0.75rem;
        line-height: 1.4;
        color: var(--pw-secondary);
      }

      .pw-field-hint {
        display: block;
        margin-top: 0.3rem;
        font-size: 0.72rem;
        color: var(--pw-secondary);
      }

      .pw-check-row {
        display: flex;
        flex-wrap: wrap;
        gap: 0.85rem 1.25rem;
        margin-top: 0.35rem;
      }

      .pw-check {
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
        font-size: 0.875rem;
        font-weight: 600;
        color: var(--pw-ink, #1e293b);
      }

      .pw-doc-tabs {
        display: inline-flex;
        padding: 0.2rem;
        border-radius: 999px;
        background: #eef1f4;
        gap: 0.15rem;
      }

      .pw-doc-tab {
        border: 0;
        background: transparent;
        color: var(--pw-secondary);
        border-radius: 999px;
        padding: 0.4rem 0.9rem;
        font: inherit;
        font-size: 0.8125rem;
        font-weight: 600;
        cursor: pointer;
      }

      .pw-doc-tab.is-active {
        background: #fff;
        color: var(--pw-ink, #1e293b);
        box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
      }

      .pw-doc-layout {
        display: grid;
        grid-template-columns: minmax(0, 0.95fr) minmax(280px, 1.05fr);
        gap: 1.15rem 1.35rem;
        align-items: start;
      }

      @media (max-width: 980px) {
        .pw-doc-layout {
          grid-template-columns: 1fr;
        }
      }

      .pw-letter-sheet {
        --letter-primary: #155c36;
        --letter-deep: #0f3d21;
        --letter-gold: #d97706;
        --letter-soft: #e8f5ee;
        background: #fff;
        border: 1px solid rgba(15, 23, 42, 0.08);
        border-radius: 4px;
        box-shadow:
          0 1px 0 rgba(15, 23, 42, 0.04),
          0 18px 40px rgba(15, 23, 42, 0.08);
        padding: 1.15rem 1.2rem 1rem;
        min-height: 420px;
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        position: relative;
      }

      .pw-letter-sheet::before {
        content: '';
        position: absolute;
        inset: 0 auto 0 0;
        width: 5px;
        background: linear-gradient(180deg, var(--letter-deep), var(--letter-primary) 55%, var(--letter-gold));
        border-radius: 4px 0 0 4px;
      }

      .pw-letter-head {
        padding-left: 0.35rem;
      }

      .pw-letter-brand {
        display: flex;
        align-items: center;
        gap: 0.7rem;
      }

      .pw-letter-mark {
        width: 2.6rem;
        height: 2.6rem;
        object-fit: contain;
        border-radius: 6px;
        background: var(--letter-soft);
        padding: 3px;
        border: 1px solid color-mix(in srgb, var(--letter-primary) 18%, #fff);
      }

      .pw-letter-brand strong {
        display: block;
        font-size: 0.98rem;
        font-weight: 700;
        color: var(--letter-deep);
        line-height: 1.2;
      }

      .pw-letter-brand span {
        font-size: 0.72rem;
        font-weight: 600;
        color: var(--pw-secondary);
        letter-spacing: 0.04em;
        text-transform: uppercase;
      }

      .pw-letter-rule {
        height: 3px;
        margin: 0.7rem 0 0.55rem;
        border-radius: 999px;
        background: linear-gradient(90deg, var(--letter-primary), var(--letter-gold));
      }

      .pw-letter-address {
        margin: 0;
        font-family: inherit;
        font-size: 0.78rem;
        line-height: 1.45;
        white-space: pre-wrap;
        color: var(--pw-secondary);
      }

      .pw-letter-meta {
        display: flex;
        justify-content: space-between;
        gap: 0.75rem;
        font-size: 0.72rem;
        color: var(--pw-secondary);
        padding-left: 0.35rem;
      }

      .pw-letter-title {
        margin: 0;
        padding-left: 0.35rem;
        font-size: 1.05rem;
        font-weight: 700;
        color: var(--letter-primary);
      }

      .pw-letter-salutation,
      .pw-letter-body {
        margin: 0;
        padding-left: 0.35rem;
        font-size: 0.9rem;
        line-height: 1.55;
        color: var(--pw-ink, #1e293b);
      }

      .pw-letter-salutation {
        font-weight: 600;
      }

      .pw-doc-amount {
        margin: 0;
        padding-left: 0.35rem;
        font-size: 1.35rem;
        font-weight: 700;
        color: var(--letter-deep);
      }

      .pw-letter-sign {
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
        margin-top: 0.35rem;
        padding-left: 0.35rem;
        font-size: 0.85rem;
        color: var(--pw-ink, #1e293b);
      }

      .pw-letter-sign strong {
        margin-top: 1.1rem;
        font-size: 0.92rem;
      }

      .pw-letter-sign em {
        font-style: normal;
        font-size: 0.75rem;
        color: var(--pw-secondary);
      }

      .pw-letter-foot {
        margin-top: auto;
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 1rem;
        padding: 0.85rem 0 0 0.35rem;
        border-top: 1px dashed var(--pw-separator, #d8dce2);
        font-size: 0.75rem;
        color: var(--pw-secondary);
      }

      .pw-letter-foot img {
        flex: 0 0 auto;
        border-radius: 6px;
        border: 1px solid var(--pw-separator, #e2e5ea);
        background: #fff;
      }

      .pw-letter-sheet[data-kind='receipt'] .pw-letter-title,
      .pw-letter-sheet[data-kind='invoice'] .pw-letter-title {
        font-size: 1.15rem;
      }

      .pw-security-panel {
        margin-top: 1rem;
      }

      .pw-security-panel:first-of-type {
        margin-top: 0;
      }
    `,
  ],
})
export class SettingsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly brandingService = inject(BrandingService);
  private readonly brandingLoader = inject(TenantBrandingLoader);
  private readonly confirm = inject(ConfirmService);

  readonly themeColorSlots: ReadonlyArray<{ key: ThemeColorKey; label: string }> = [
    { key: 'primary', label: 'Primary' },
    { key: 'primaryHover', label: 'Primary Hover' },
    { key: 'secondary', label: 'Secondary' },
    { key: 'secondaryHover', label: 'Secondary Hover' },
    { key: 'danger', label: 'Danger' },
    { key: 'dangerHover', label: 'Danger Hover' },
    { key: 'warning', label: 'Warning' },
    { key: 'soft', label: 'Soft Tint' },
    { key: 'deepGreen', label: 'Sidebar Deep' },
    { key: 'gold', label: 'Gold Accent' },
    { key: 'light', label: 'Light Wash' },
  ];

  readonly settings = signal<SettingValue[]>([]);
  readonly chain = signal<SettingValue[]>([]);
  readonly mfaStatus = signal<'off' | 'pending' | 'enabled'>('off');
  readonly mfaQrDataUrl = signal<string | null>(null);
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
  readonly brandingSaving = signal(false);
  readonly logoMarkUploading = signal(false);
  readonly logoUploading = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly brandingPreview = signal<TenantBrandTheme & { shortName: string }>({
    shortName: '',
    primary: '#155c36',
    primaryHover: '#0f3d21',
    secondary: '#1e293b',
    secondaryHover: '#0f172a',
    danger: '#dc2626',
    dangerHover: '#b91c1c',
    warning: '#d97706',
    soft: '#e8f5ee',
    deepGreen: '#0f3d21',
    green: '#155c36',
    gold: '#d97706',
    light: '#f4f5f7',
  });
  readonly docPreview = signal<{
    kind: string;
    title: string;
    header: string;
    body: string;
    footer: string;
    qrDataUrl: string | null;
    amountMinor?: number;
  } | null>(null);
  readonly docPreviewBusy = signal(false);
  readonly docPreviewKind = signal<'letter' | 'receipt' | 'invoice'>('letter');
  readonly modal = signal<'setting' | 'passkey' | 'mfa' | null>(null);
  readonly scopeBranches = signal<ScopeRef[]>([]);
  readonly scopeSections = signal<ScopeRef[]>([]);
  readonly scopeClasses = signal<ScopeRef[]>([]);
  readonly query = signal('');
  readonly scopeFilter = signal('all');
  readonly inheritanceKey = signal('attendance.geofence.enabled');
  readonly inheritanceScopeType = signal<
    'tenant' | 'branch' | 'section' | 'class' | 'programme' | 'user'
  >('tenant');
  readonly inheritanceScopeId = signal('');
  readonly inheritanceChain = signal<SettingValue[]>([]);
  readonly inheritanceScopeOptions = computed(() => {
    switch (this.inheritanceScopeType()) {
      case 'branch':
        return this.scopeBranches();
      case 'section':
        return this.scopeSections();
      case 'class':
        return this.scopeClasses();
      default:
        return [] as ScopeRef[];
    }
  });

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

  readonly brandingForm = this.fb.nonNullable.group({
    displayName: ['', Validators.required],
    shortName: ['', Validators.required],
    logoMarkUrl: [''],
    logoUrl: [''],
    primary: ['#155c36', Validators.required],
    primaryHover: ['#0f3d21', Validators.required],
    secondary: ['#1e293b', Validators.required],
    secondaryHover: ['#0f172a', Validators.required],
    danger: ['#dc2626', Validators.required],
    dangerHover: ['#b91c1c', Validators.required],
    warning: ['#d97706', Validators.required],
    soft: ['#e8f5ee', Validators.required],
    deepGreen: ['#0f3d21', Validators.required],
    gold: ['#d97706', Validators.required],
    light: ['#f4f5f7', Validators.required],
    letterHeader: ['{{schoolName}}\n{{branchName}}\n{{address}}', Validators.required],
    letterFooter: ['Generated by Plentywise · Verify with QR code', Validators.required],
    receiptTitle: ['Official Fee Receipt', Validators.required],
    invoiceTitle: ['Fee Invoice', Validators.required],
    showQrOnLetters: [true],
    showQrOnReceipts: [true],
    showQrOnInvoices: [true],
  });

  private docPreviewTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit() {
    this.reload();
    this.reloadPasskeys();
    this.loadScopeRefs();
    this.syncBrandingFormFromSettings();
    this.brandingForm.valueChanges.subscribe(() => {
      this.pushBrandingPreview();
      this.scheduleDocumentPreview();
    });
    if (!this.auth.hasPermission('settings.values.update')) {
      this.brandingForm.disable({ emitEvent: false });
    }
    this.form.controls.scopeType.valueChanges.subscribe((scopeType) => {
      if (scopeType === 'tenant') {
        this.form.patchValue({ scopeId: '' });
      }
    });
  }

  private scheduleDocumentPreview() {
    if (this.docPreviewTimer) {
      clearTimeout(this.docPreviewTimer);
    }
    this.docPreviewTimer = setTimeout(() => this.refreshDocumentPreview(), 350);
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

  readonly todayLetterDate = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  readonly letterTokenHint = 'Tokens: {{schoolName}}, {{branchName}}, {{address}}';

  scrollToId(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  scrollToBranding() {
    this.scrollToId('settings-branding');
  }

  scrollToAdvanced() {
    this.scrollToId('settings-advanced');
  }

  letterHeaderPreview(): string {
    const raw = this.brandingForm.getRawValue();
    return (raw.letterHeader || '')
      .replaceAll('{{schoolName}}', raw.displayName || 'School Name')
      .replaceAll('{{branchName}}', 'Main Campus')
      .replaceAll('{{address}}', 'School Address');
  }

  scopeTypeLabel(scopeType: string) {
    if (scopeType === 'tenant') {
      return 'School';
    }
    if (!scopeType) {
      return '—';
    }
    return scopeType.charAt(0).toUpperCase() + scopeType.slice(1);
  }

  scopeLabel(scopeType: string, scopeId: string | null): string {
    if (scopeType === 'tenant' || !scopeId) {
      return scopeType === 'tenant' ? 'School (default)' : '—';
    }
    if (scopeType === 'branch') {
      return this.scopeBranches().find((row) => row.id === scopeId)?.name ?? scopeId;
    }
    if (scopeType === 'section') {
      return this.scopeSections().find((row) => row.id === scopeId)?.name ?? scopeId;
    }
    if (scopeType === 'class') {
      return this.scopeClasses().find((row) => row.id === scopeId)?.name ?? scopeId;
    }
    return scopeId;
  }

  onInheritanceScopeType(value: string) {
    const next = (
      ['tenant', 'branch', 'section', 'class', 'programme', 'user'] as const
    ).includes(value as 'tenant')
      ? (value as 'tenant' | 'branch' | 'section' | 'class' | 'programme' | 'user')
      : 'tenant';
    this.inheritanceScopeType.set(next);
    this.inheritanceScopeId.set('');
  }

  loadInheritanceChain() {
    const key = this.inheritanceKey().trim();
    if (!key) {
      return;
    }
    const scopeType = this.inheritanceScopeType();
    const scopeId = this.inheritanceScopeId();
    if (scopeType !== 'tenant' && !scopeId) {
      this.error.set('Select a scope record to resolve the chain');
      return;
    }
    const params: Record<string, string> =
      scopeType === 'tenant' ? { scopeType: 'tenant' } : { scopeType, scopeId };
    this.http
      .get<SettingValue[]>(`${API_BASE}/tenant/settings/${encodeURIComponent(key)}/chain`, { params })
      .subscribe({
        next: (rows) => this.inheritanceChain.set(rows),
        error: (err) => this.error.set(err?.error?.message ?? 'Failed to resolve inheritance chain'),
      });
  }

  presetKeys() {
    const known = [
      'modules.islamiyyah.enabled',
      'modules.ops.hostel.enabled',
      'modules.ops.clinic.enabled',
      'modules.ops.library.enabled',
      'modules.ops.procurement.enabled',
      'modules.ops.website.enabled',
      'modules.payroll.enabled',
      'modules.accounting.enabled',
      'modules.expenses.enabled',
      'modules.lms.enabled',
      'modules.cbt.enabled',
      'academics.tvet.enabled',
      'policies.inspection.cadence_days',
      'policies.fee.disclosure',
      'modules.cbt',
      'modules.lms',
      'attendance.geofence.required',
      'fees.currency',
      'admissions.auto_admission_number',
      'admissions.allow_manual_admission_number',
      'admissions.number_prefix',
      'admissions.number_pattern',
      'admissions.number_sequence_scope',
    ];
    const present = new Set(this.settings().map((row) => row.key));
    return known.filter(
      (key) =>
        !key.startsWith('branding.') &&
        (present.has(key) || key.startsWith('modules.') || key.startsWith('admissions.')),
    );
  }

  presetHint(key: string) {
    if (key === 'branding.display_name') {
      return 'Full school name on login and emails';
    }
    if (key === 'branding.short_name') {
      return 'Short label for sidebar, boot splash, and title';
    }
    if (key === 'branding.logo_mark_url') {
      return 'Uploaded square mark for preloader and sidebar';
    }
    if (key === 'branding.logo_url') {
      return 'Uploaded wide logo for login card';
    }
    if (key === 'branding.theme') {
      return 'Theme colours: deepGreen, green, gold, light';
    }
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
    if (key === 'admissions.auto_admission_number') {
      return 'Auto-generate admission numbers when omitted';
    }
    if (key === 'admissions.allow_manual_admission_number') {
      return 'Allow staff to type a custom admission number';
    }
    if (key === 'admissions.number_prefix') {
      return 'Literal {PREFIX} token (e.g. MPSG, STU)';
    }
    if (key === 'admissions.number_pattern') {
      return 'Template: {PREFIX}/{YYYY}/{SEQ:4}; also {YY} {BRANCH} {SESSION} {RAND:n}';
    }
    if (key === 'admissions.number_sequence_scope') {
      return 'Sequence bucket: school | branch | year | branch_year | session | branch_session';
    }
    return 'School policy key';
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
      next: (rows) => {
        this.settings.set(rows);
        this.syncBrandingFormFromSettings();
      },
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load settings'),
    });
  }

  private syncBrandingFormFromSettings() {
    const fallback = this.brandingService.branding();
    const theme = this.resolveThemeFromSettings(fallback.theme);
    const docsRow = this.settingFor('branding.documents');
    const docs =
      docsRow?.value && typeof docsRow.value === 'object' && !Array.isArray(docsRow.value)
        ? (docsRow.value as Record<string, unknown>)
        : {};
    this.brandingForm.patchValue(
      {
        displayName: this.settingString('branding.display_name', fallback.displayName),
        shortName: this.settingString('branding.short_name', fallback.shortName),
        logoMarkUrl: this.settingString('branding.logo_mark_url', fallback.logoMarkUrl),
        logoUrl: this.settingString('branding.logo_url', fallback.logoUrl),
        ...theme,
        letterHeader: String(docs['letterHeader'] ?? '{{schoolName}}\n{{branchName}}\n{{address}}'),
        letterFooter: String(docs['letterFooter'] ?? 'Generated by Plentywise · Verify with QR code'),
        receiptTitle: String(docs['receiptTitle'] ?? 'Official Fee Receipt'),
        invoiceTitle: String(docs['invoiceTitle'] ?? 'Fee Invoice'),
        showQrOnLetters: docs['showQrOnLetters'] !== false,
        showQrOnReceipts: docs['showQrOnReceipts'] !== false,
        showQrOnInvoices: docs['showQrOnInvoices'] !== false,
      },
      { emitEvent: false },
    );
    this.pushBrandingPreview();
    this.refreshDocumentPreview('letter');
  }

  private settingString(key: string, fallback: string): string {
    const row = this.settingFor(key);
    const value = row?.value;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed || fallback;
    }
    if (value == null) {
      return fallback;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }
    return fallback;
  }

  private resolveThemeFromSettings(fallback: TenantBrandTheme): TenantBrandTheme {
    const row = this.settingFor('branding.theme');
    const value = row?.value;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ...fallback };
    }
    const partial = value as Partial<TenantBrandTheme>;
    const hex = (candidate: unknown, def: string) =>
      typeof candidate === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(candidate.trim())
        ? candidate.trim()
        : def;
    const primary = hex(partial.primary ?? partial.green, fallback.primary);
    return {
      primary,
      primaryHover: hex(partial.primaryHover ?? partial.deepGreen, fallback.primaryHover),
      secondary: hex(partial.secondary, fallback.secondary),
      secondaryHover: hex(partial.secondaryHover, fallback.secondaryHover),
      danger: hex(partial.danger, fallback.danger),
      dangerHover: hex(partial.dangerHover, fallback.dangerHover),
      warning: hex(partial.warning ?? partial.gold, fallback.warning),
      soft: hex(partial.soft, fallback.soft),
      deepGreen: hex(partial.deepGreen, fallback.deepGreen),
      green: primary,
      gold: hex(partial.gold, fallback.gold),
      light: hex(partial.light, fallback.light),
    };
  }

  pushBrandingPreview() {
    const raw = this.brandingForm.getRawValue();
    this.brandingPreview.set({
      shortName: raw.shortName,
      primary: raw.primary,
      primaryHover: raw.primaryHover,
      secondary: raw.secondary,
      secondaryHover: raw.secondaryHover,
      danger: raw.danger,
      dangerHover: raw.dangerHover,
      warning: raw.warning,
      soft: raw.soft,
      deepGreen: raw.deepGreen,
      green: raw.primary,
      gold: raw.gold,
      light: raw.light,
    });
    // Live apply so admins see chrome change while editing.
    this.brandingService.apply({
      displayName: raw.displayName,
      shortName: raw.shortName,
      logoMarkUrl: raw.logoMarkUrl,
      logoUrl: raw.logoUrl,
      theme: {
        primary: raw.primary,
        primaryHover: raw.primaryHover,
        secondary: raw.secondary,
        secondaryHover: raw.secondaryHover,
        danger: raw.danger,
        dangerHover: raw.dangerHover,
        warning: raw.warning,
        soft: raw.soft,
        deepGreen: raw.deepGreen,
        green: raw.primary,
        gold: raw.gold,
        light: raw.light,
      },
      documents: {
        letterHeader: raw.letterHeader,
        letterFooter: raw.letterFooter,
        receiptTitle: raw.receiptTitle,
        invoiceTitle: raw.invoiceTitle,
        showQrOnLetters: raw.showQrOnLetters,
        showQrOnReceipts: raw.showQrOnReceipts,
        showQrOnInvoices: raw.showQrOnInvoices,
      },
    });
  }

  refreshDocumentPreview(kind: 'letter' | 'receipt' | 'invoice' = this.docPreviewKind()) {
    this.docPreviewKind.set(kind);
    const raw = this.brandingForm.getRawValue();
    const localPreview = this.buildLocalDocumentPreview(kind, raw);
    this.docPreview.set(localPreview);

    if (!this.auth.hasPermission('settings.values.view') && !this.auth.hasPermission('settings.values.update')) {
      return;
    }
    this.docPreviewBusy.set(true);
    this.http
      .post<{
        kind: string;
        title: string;
        header: string;
        body: string;
        footer: string;
        qrDataUrl: string | null;
        amountMinor?: number;
      }>(`${API_BASE}/tenant/documents/preview`, {
        kind,
        schoolName: raw.displayName,
        themePrimary: raw.primary,
        documents: {
          letterHeader: raw.letterHeader,
          letterFooter: raw.letterFooter,
          receiptTitle: raw.receiptTitle,
          invoiceTitle: raw.invoiceTitle,
          showQrOnLetters: raw.showQrOnLetters,
          showQrOnReceipts: raw.showQrOnReceipts,
          showQrOnInvoices: raw.showQrOnInvoices,
        },
      })
      .subscribe({
        next: (preview) => {
          this.docPreview.set(preview);
          this.docPreviewBusy.set(false);
        },
        error: () => {
          this.docPreviewBusy.set(false);
        },
      });
  }

  private buildLocalDocumentPreview(
    kind: 'letter' | 'receipt' | 'invoice',
    raw: ReturnType<typeof this.brandingForm.getRawValue>,
  ) {
    const header = this.letterHeaderPreview();
    if (kind === 'letter') {
      return {
        kind,
        title: 'Offer Of Admission',
        header,
        body: 'This letter confirms the offer of admission for the 2025/2026 academic session. Reporting date and fee schedule will follow under separate cover.',
        footer: raw.letterFooter,
        qrDataUrl: raw.showQrOnLetters ? this.docPreview()?.qrDataUrl ?? null : null,
      };
    }
    if (kind === 'receipt') {
      return {
        kind,
        title: raw.receiptTitle,
        header,
        body: 'Payment received for Second Term tuition.',
        footer: raw.letterFooter,
        qrDataUrl: raw.showQrOnReceipts ? this.docPreview()?.qrDataUrl ?? null : null,
        amountMinor: 8500000,
      };
    }
    return {
      kind,
      title: raw.invoiceTitle,
      header,
      body: 'Second Term 2025/2026 tuition invoice.',
      footer: raw.letterFooter,
      qrDataUrl: raw.showQrOnInvoices ? this.docPreview()?.qrDataUrl ?? null : null,
      amountMinor: 8500000,
    };
  }

  onThemeColorPick(key: ThemeColorKey, event: Event) {
    const hex = (event.target as HTMLInputElement).value;
    this.brandingForm.patchValue({ [key]: hex });
  }

  onThemeColorHex(key: ThemeColorKey, event: Event) {
    const hex = ((event.target as HTMLInputElement).value || '').trim();
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex)) {
      this.brandingForm.patchValue({ [key]: hex }, { emitEvent: false });
      this.pushBrandingPreview();
    }
  }

  onLogoUpload(kind: 'mark' | 'logo', event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.auth.hasPermission('settings.values.update')) {
      return;
    }
    const uploading = kind === 'mark' ? this.logoMarkUploading : this.logoUploading;
    uploading.set(true);
    this.error.set('');
    const body = new FormData();
    body.append('file', file, file.name);
    this.http
      .post<{ url: string }>(`${API_BASE}/tenant/media/upload?purpose=branding`, body)
      .subscribe({
        next: (result) => {
          uploading.set(false);
          if (kind === 'mark') {
            this.brandingForm.patchValue({ logoMarkUrl: result.url });
          } else {
            this.brandingForm.patchValue({ logoUrl: result.url });
          }
          this.pushBrandingPreview();
          this.notice.set(kind === 'mark' ? 'Logo mark uploaded. Save branding to apply.' : 'Logo uploaded. Save branding to apply.');
        },
        error: (err: unknown) => {
          uploading.set(false);
          this.error.set(this.readError(err, 'Could not upload image'));
        },
      });
  }

  async clearLogo(kind: 'mark' | 'logo') {
    const ok = await this.confirm.ask({
      title: kind === 'mark' ? 'Remove logo mark?' : 'Remove wide logo?',
      message: 'The image will be cleared from branding. Save branding to keep the change.',
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) {
      return;
    }
    if (kind === 'mark') {
      this.brandingForm.patchValue({ logoMarkUrl: '' });
    } else {
      this.brandingForm.patchValue({ logoUrl: '' });
    }
    this.pushBrandingPreview();
  }

  onPreviewImgError(event: Event) {
    (event.target as HTMLImageElement).style.display = 'none';
  }

  async saveBranding() {
    if (!this.auth.hasPermission('settings.values.update') || this.brandingForm.invalid) {
      return;
    }
    const raw = this.brandingForm.getRawValue();
    const theme: TenantBrandTheme = {
      primary: raw.primary,
      primaryHover: raw.primaryHover,
      secondary: raw.secondary,
      secondaryHover: raw.secondaryHover,
      danger: raw.danger,
      dangerHover: raw.dangerHover,
      warning: raw.warning,
      soft: raw.soft,
      deepGreen: raw.deepGreen,
      green: raw.primary,
      gold: raw.gold,
      light: raw.light,
    };
    const documents = {
      letterHeader: raw.letterHeader,
      letterFooter: raw.letterFooter,
      receiptTitle: raw.receiptTitle,
      invoiceTitle: raw.invoiceTitle,
      showQrOnLetters: raw.showQrOnLetters,
      showQrOnReceipts: raw.showQrOnReceipts,
      showQrOnInvoices: raw.showQrOnInvoices,
    };
    const updates: Array<{ key: string; value: unknown }> = [
      { key: 'branding.display_name', value: raw.displayName.trim() },
      { key: 'branding.short_name', value: raw.shortName.trim() },
      { key: 'branding.logo_mark_url', value: raw.logoMarkUrl.trim() },
      { key: 'branding.logo_url', value: raw.logoUrl.trim() },
      { key: 'branding.theme', value: theme },
      { key: 'branding.documents', value: documents },
    ];
    this.brandingSaving.set(true);
    this.error.set('');
    try {
      await Promise.all(
        updates.map(({ key, value }) =>
          firstValueFrom(
            this.http.put(`${API_BASE}/tenant/settings/${encodeURIComponent(key)}`, {
              value,
              scopeType: 'tenant',
              scopeId: null,
            }),
          ),
        ),
      );
      this.reload();
      await this.brandingLoader.refreshFromSession();
    } catch (err: unknown) {
      const httpErr = err as { error?: { message?: string }; message?: string };
      this.error.set(httpErr?.error?.message ?? httpErr?.message ?? 'Branding save failed');
    } finally {
      this.brandingSaving.set(false);
    }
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
    this.http.post<{ otpauthUrl: string; qrDataUrl: string }>(`${API_BASE}/tenant/auth/mfa/enroll`, {}).subscribe({
      next: (result) => {
        this.mfaQrDataUrl.set(result.qrDataUrl);
        this.mfaStatus.set('pending');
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
          this.mfaStatus.set('enabled');
          this.mfaQrDataUrl.set(null);
          this.closeModal();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message ?? 'MFA confirm failed');
        },
      });
  }

  private readError(err: unknown, fallback: string) {
    const message =
      err && typeof err === 'object' && 'error' in err
        ? (err as { error?: { message?: string } }).error?.message
        : undefined;
    return message || fallback;
  }
}
