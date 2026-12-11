import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { IconComponent, LoginShellComponent, PageHeaderComponent } from '@plentywise/ui';
import { AuthService } from './auth.service';

const AGENCY_ACCOUNTS = [
  { agency: 'Federal MoE', email: 'fmoe@education.gov.ng' },
  { agency: 'State MoE', email: 'moe@zamfara.edu.ng' },
  { agency: 'UBEC', email: 'ubec@zamfara.edu.ng' },
  { agency: 'ZSUBEB', email: 'zsubeb@zamfara.edu.ng' },
  { agency: 'Gusau LGEA', email: 'gusau.lgea@zamfara.edu.ng' },
  { agency: 'Kaura Namoda LGEA', email: 'kaura.lgea@zamfara.edu.ng' },
  { agency: 'Talata Mafara LGEA', email: 'talata.lgea@zamfara.edu.ng' },
] as const;

@Component({
  selector: 'pw-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, LoginShellComponent, PageHeaderComponent, IconComponent],
  template: `
    <pw-login-shell product="Plentywise" workspace="Zamfara">
      <pw-page-header
        title="Sign in"
        subtitle="Sign in with your Ministry, UBEC, ZSUBEB or LGEA agency email"
      />
      <div class="pw-agency-picks" role="group" aria-label="Agency accounts">
        @for (account of agencies; track account.email) {
          <button type="button" class="pw-agency-chip" (click)="pickAgency(account.email)">
            {{ account.agency }}
          </button>
        }
      </div>
      <form class="pw-form" [formGroup]="form" (ngSubmit)="submit()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Email</span>
            <span class="pw-field-control">
              <img class="pw-field-icon-img" src="/brand/icon-email.svg" alt="" width="20" height="20" />
              <input
                formControlName="email"
                type="email"
                autocomplete="username"
                placeholder="E.g. zsubeb@zamfara.edu.ng"
              />
            </span>
          </label>
          <label class="pw-field">
            <span>Password</span>
            <span class="pw-field-control">
              <img class="pw-field-icon-img" src="/brand/icon-lock.svg" alt="" width="20" height="20" />
              <input
                formControlName="password"
                [type]="showPassword() ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="Enter your password"
              />
              <button
                type="button"
                class="pw-field-toggle"
                (click)="showPassword.set(!showPassword())"
                [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
              >
                <pw-icon [name]="showPassword() ? 'eye-off' : 'eye'" />
              </button>
            </span>
          </label>
        </div>
        @if (error()) {
          <p class="pw-banner" role="alert">{{ error() }}</p>
        }
        <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || busy()">
          <img src="/brand/icon-sign-in.svg" alt="" width="14" height="14" />
          {{ busy() ? 'Signing in…' : 'Sign In' }}
        </button>
      </form>
      <div class="pw-login-divider"><span>Or use another method</span></div>
      <button
        type="button"
        class="pw-button pw-button-secondary pw-button-block"
        (click)="signInWithPasskey()"
        [disabled]="busy()"
      >
        {{ busy() ? 'Waiting for passkey…' : 'Sign in with Passkey' }}
      </button>
    </pw-login-shell>
  `,
  styles: [
    `
      .pw-agency-picks {
        position: relative;
        z-index: 1;
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin: 0 0 18px;
        max-width: 420px;
        animation: pw-rise 0.45s ease 0.05s both;
      }
      .pw-agency-chip {
        appearance: none;
        border: 1px solid var(--pw-separator, #e3ebe6);
        background: #fff;
        color: var(--pw-secondary, #5a646c);
        border-radius: 999px;
        padding: 7px 12px;
        font: inherit;
        font-size: 12px;
        font-weight: 650;
        cursor: pointer;
        transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
      }
      .pw-agency-chip:hover {
        background: var(--pw-accent-soft, #e7f5ec);
        color: var(--pw-accent-deep, #14532d);
        border-color: color-mix(in oklab, var(--pw-accent, #1a6b38) 28%, #e3ebe6);
      }
    `,
  ],
})
export class LoginPageComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  readonly agencies = AGENCY_ACCOUNTS;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);

  readonly form = this.fb.nonNullable.group({
    email: ['zsubeb@zamfara.edu.ng', [Validators.required, Validators.email]],
    password: ['ChangeMeNow!', [Validators.required, Validators.minLength(8)]],
  });

  pickAgency(email: string) {
    this.form.patchValue({ email });
    this.error.set('');
  }

  async submit() {
    if (this.form.invalid) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const { email, password } = this.form.getRawValue();
      await this.auth.login(email, password);
      await this.router.navigateByUrl(this.homePath());
    } catch (err: unknown) {
      this.error.set(this.readError(err));
    } finally {
      this.busy.set(false);
    }
  }

  async signInWithPasskey() {
    this.busy.set(true);
    this.error.set('');
    try {
      const email = this.form.controls.email.value?.trim();
      await this.auth.loginWithPasskey(email || undefined);
      await this.router.navigateByUrl(this.homePath());
    } catch (err: unknown) {
      this.error.set(this.readError(err, 'Passkey sign-in failed'));
    } finally {
      this.busy.set(false);
    }
  }

  private homePath() {
    return this.auth.homePath();
  }

  private readError(err: unknown, fallback = 'Sign-in failed') {
    const httpErr = err as {
      status?: number;
      error?: { message?: string };
      message?: string;
      name?: string;
    };
    if (httpErr?.name === 'NotAllowedError') {
      return 'Passkey prompt was cancelled';
    }
    return (
      httpErr?.error?.message ??
      (httpErr?.status === 0
        ? 'Cannot reach the API at http://localhost:3100 — is pnpm start:api running?'
        : null) ??
      httpErr?.message ??
      fallback
    );
  }
}
