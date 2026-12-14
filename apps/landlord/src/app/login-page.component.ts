import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { IconComponent, LoginShellComponent, PageHeaderComponent } from '@plentywise/ui';
import { AuthService } from './auth.service';
import { PlatformBrandingService } from './platform-branding.service';

@Component({
  selector: 'pw-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, LoginShellComponent, PageHeaderComponent, IconComponent],
  template: `
    <pw-login-shell product="Plentywise" [workspace]="workspace()">
      <pw-page-header
        title="Welcome back"
        subtitle="Sign in with your ministry, basic-education board or local education authority email"
      />
      <div class="pw-agency-picks" role="group" aria-label="Agency accounts">
        @for (account of agencies(); track account.email) {
          <button
            type="button"
            class="pw-agency-chip"
            [class.is-active]="form.controls.email.value === account.email"
            [attr.aria-pressed]="form.controls.email.value === account.email"
            (click)="pickAgency(account.email)"
          >
            {{ account.agency }}
          </button>
        }
      </div>
      <form class="pw-form" [formGroup]="form" (ngSubmit)="submit()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Email address</span>
            <span class="pw-field-control">
              <span class="pw-field-icon" aria-hidden="true"><pw-icon name="mail" /></span>
              <input
                formControlName="email"
                type="email"
                autocomplete="username"
                placeholder="agency@education.gov.ng"
              />
            </span>
          </label>
          <label class="pw-field">
            <span>Password</span>
            <span class="pw-field-control">
              <span class="pw-field-icon" aria-hidden="true"><pw-icon name="lock" /></span>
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
        @if (mfaStep()) {
          <label class="pw-field">
            <span>Authenticator code</span>
            <input
              [value]="mfaCode()"
              (input)="mfaCode.set($any($event.target).value)"
              inputmode="numeric"
              autocomplete="one-time-code"
              placeholder="6-digit code"
            />
          </label>
        }
        @if (error()) {
          <p class="pw-banner" role="alert">{{ error() }}</p>
        }
        @if (mfaStep()) {
          <button
            class="pw-button pw-button-primary pw-button-block"
            type="button"
            [disabled]="mfaCode().length < 6 || busy()"
            (click)="submitMfa()"
          >
            {{ busy() ? 'Verifying…' : 'Verify MFA' }}
          </button>
        } @else {
          <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || busy()">
            {{ busy() ? 'Signing in…' : 'Sign in' }}
          </button>
        }
      </form>
      <div class="pw-login-divider"><span>or</span></div>
      <button
        type="button"
        class="pw-button pw-button-secondary pw-button-block"
        (click)="signInWithPasskey()"
        [disabled]="busy()"
      >
        {{ busy() ? 'Waiting for passkey…' : 'Sign in with passkey' }}
      </button>
    </pw-login-shell>
  `,
})
export class LoginPageComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly branding = inject(PlatformBrandingService);

  readonly agencies = computed(
    () => this.branding.branding()?.agencies ?? [],
  );
  readonly workspace = computed(() => this.branding.branding()?.workspaceLabel ?? 'Education');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);
  readonly mfaStep = signal(false);
  readonly mfaToken = signal('');
  readonly mfaCode = signal('');

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['ChangeMeNow!', [Validators.required, Validators.minLength(8)]],
  });

  constructor() {
    effect(() => {
      const first = this.agencies()[0];
      if (first && !this.form.controls.email.value) {
        this.form.patchValue({ email: first.email });
      }
    });
  }

  ngOnInit() {
    this.branding.load();
  }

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
      const result = await this.auth.login(email, password);
      if (result.mfaRequired) {
        this.mfaToken.set(result.mfaToken);
        this.mfaStep.set(true);
        return;
      }
      await this.router.navigateByUrl(this.homePath());
    } catch (err: unknown) {
      this.error.set(this.readError(err));
    } finally {
      this.busy.set(false);
    }
  }

  async submitMfa() {
    if (this.mfaCode().length < 6) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.verifyMfa(this.mfaToken(), this.mfaCode().trim());
      await this.router.navigateByUrl(this.homePath());
    } catch (err: unknown) {
      this.error.set(this.readError(err, 'MFA verification failed'));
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
