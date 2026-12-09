import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { PageHeaderComponent } from '@plentywise/ui';
import { AuthService } from './auth.service';

@Component({
  selector: 'pw-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent],
  template: `
    <div class="pw-app login-shell">
      <section class="pw-group pw-glass login-card">
        <pw-page-header
          brand="Plentywise Landlord"
          title="Sign in"
          subtitle="Platform administration for tenant provisioning and lifecycle."
        />
        <form class="pw-form" [formGroup]="form" (ngSubmit)="submit()">
          <div class="pw-inset">
            <label class="pw-field">
              <span>Email</span>
              <input formControlName="email" type="email" autocomplete="username" />
            </label>
            <label class="pw-field">
              <span>Password</span>
              <input formControlName="password" type="password" autocomplete="current-password" />
            </label>
          </div>
          @if (error()) {
            <p class="pw-banner" role="alert">{{ error() }}</p>
          }
          <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || busy()">
            {{ busy() ? 'Signing in…' : 'Sign in' }}
          </button>
        </form>
      </section>
    </div>
  `,
  styles: [
    `
      .login-shell {
        display: grid;
        place-items: center;
        grid-template-columns: 1fr;
        min-height: 100dvh;
      }
      .login-card {
        width: min(100%, 420px);
      }
    `,
  ],
})
export class LoginPageComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  readonly busy = signal(false);
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    email: ['admin@plentywise.local', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  async submit() {
    if (this.form.invalid) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const { email, password } = this.form.getRawValue();
      await this.auth.login(email, password);
      await this.router.navigateByUrl('/tenants');
    } catch (err: unknown) {
      const message =
        (err as { error?: { message?: string }; message?: string })?.error?.message ??
        (err as { message?: string })?.message ??
        'Sign-in failed';
      this.error.set(message);
    } finally {
      this.busy.set(false);
    }
  }
}
