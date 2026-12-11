import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { IconComponent, LoginShellComponent, PageHeaderComponent } from '@plentywise/ui';
import { AuthService } from './auth.service';

@Component({
  selector: 'pw-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, LoginShellComponent, PageHeaderComponent, IconComponent],
  template: `
    <pw-login-shell product="Plentywise" workspace="School">
      <pw-page-header
        title="Welcome back"
        subtitle="Sign in to your Plentywise Education Portal"
      />
      <form class="pw-form" [formGroup]="form" (ngSubmit)="submit()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>School hostname</span>
            <span class="pw-field-control">
              <span class="pw-field-icon" aria-hidden="true"><pw-icon name="building" /></span>
              <input
                formControlName="tenantHost"
                autocomplete="off"
                spellcheck="false"
                placeholder="alhikmah.school.plentywise.local"
              />
            </span>
          </label>
          <label class="pw-field">
            <span>Email address</span>
            <span class="pw-field-control">
              <span class="pw-field-icon" aria-hidden="true"><pw-icon name="mail" /></span>
              <input
                formControlName="email"
                type="email"
                autocomplete="username"
                placeholder="Enter your email address"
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
        @if (error()) {
          <p class="pw-banner" role="alert">{{ error() }}</p>
        }
        <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || busy()">
          {{ busy() ? 'Signing in…' : 'Sign in' }}
        </button>
      </form>
      <div class="pw-login-divider"><span>or</span></div>
      <button
        type="button"
        class="pw-button pw-button-secondary pw-button-block"
        (click)="signInWithPasskey()"
        [disabled]="busy() || !form.controls.tenantHost.value"
      >
        {{ busy() ? 'Waiting for passkey…' : 'Sign in with passkey' }}
      </button>
    </pw-login-shell>
  `,
})
export class LoginPageComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);

  readonly form = this.fb.nonNullable.group({
    tenantHost: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  ngOnInit() {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('impersonate') !== '1') {
      return;
    }
    const accessToken = params.get('token');
    const expiresAt = params.get('expiresAt');
    const tenantHost = params.get('host');
    if (!accessToken || !expiresAt || !tenantHost) {
      this.error.set('Impersonation link is incomplete');
      return;
    }
    this.busy.set(true);
    void this.auth
      .acceptImpersonation({ accessToken, expiresAt, tenantHost })
      .then(() => this.router.navigateByUrl('/'))
      .catch((err: unknown) => {
        this.error.set((err as { message?: string })?.message ?? 'Impersonation session failed');
      })
      .finally(() => this.busy.set(false));
  }

  async submit() {
    if (this.form.invalid) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const { tenantHost, email, password } = this.form.getRawValue();
      await this.auth.login(tenantHost, email, password);
      await this.router.navigateByUrl('/');
    } catch (err: unknown) {
      this.error.set(this.readError(err));
    } finally {
      this.busy.set(false);
    }
  }

  async signInWithPasskey() {
    const tenantHost = this.form.controls.tenantHost.value?.trim();
    if (!tenantHost) {
      this.error.set('Enter the school hostname first');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const email = this.form.controls.email.value?.trim();
      await this.auth.loginWithPasskey(tenantHost, email || undefined);
      await this.router.navigateByUrl('/');
    } catch (err: unknown) {
      this.error.set(this.readError(err, 'Passkey sign-in failed'));
    } finally {
      this.busy.set(false);
    }
  }

  private readError(err: unknown, fallback = 'Sign-in failed') {
    const httpErr = err as { error?: { message?: string }; message?: string; name?: string };
    if (httpErr?.name === 'NotAllowedError') {
      return 'Passkey prompt was cancelled';
    }
    return httpErr?.error?.message ?? httpErr?.message ?? fallback;
  }
}
