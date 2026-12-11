import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { IconComponent, LoginShellComponent, PageHeaderComponent } from '@plentywise/ui';
import { AuthService } from './auth.service';

@Component({
  selector: 'pw-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, LoginShellComponent, PageHeaderComponent, IconComponent],
  template: `
    <pw-login-shell product="Plentywise" workspace="Family">
      <pw-page-header
        title="Welcome back"
        subtitle="Sign in to your Plentywise Education Portal"
      />
      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }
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
                type="email"
                formControlName="email"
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
        <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || busy()">
          {{ busy() ? 'Signing in…' : 'Sign in' }}
        </button>
      </form>
    </pw-login-shell>
  `,
})
export class LoginPageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);

  readonly form = this.fb.nonNullable.group({
    tenantHost: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  async submit() {
    if (this.form.invalid) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    const raw = this.form.getRawValue();
    try {
      await this.auth.login(raw.tenantHost, raw.email, raw.password);
      await this.router.navigateByUrl('/');
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'error' in err
          ? ((err as { error?: { message?: string } }).error?.message ?? 'Sign in failed')
          : 'Sign in failed';
      this.error.set(message);
    } finally {
      this.busy.set(false);
    }
  }
}
