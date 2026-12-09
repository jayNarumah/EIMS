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
    <main class="pw-login">
      <pw-page-header
        brand="Government"
        title="Sign in"
        subtitle="Platform oversight access for jurisdiction-scoped aggregate reports."
      />
      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }
      <form class="pw-form pw-glass" [formGroup]="form" (ngSubmit)="submit()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Email</span>
            <input type="email" formControlName="email" autocomplete="username" />
          </label>
          <label class="pw-field">
            <span>Password</span>
            <input type="password" formControlName="password" autocomplete="current-password" />
          </label>
        </div>
        <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="form.invalid || busy()">
          {{ busy() ? 'Signing in…' : 'Sign in' }}
        </button>
      </form>
    </main>
  `,
  styles: [
    `
      .pw-login {
        display: grid;
        place-items: center;
        min-height: 100dvh;
        padding: 1.5rem;
      }
      .pw-form {
        width: min(100%, 420px);
      }
    `,
  ],
})
export class LoginPageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly busy = signal(false);
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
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
      await this.router.navigateByUrl('/');
    } catch (err: unknown) {
      const message =
        (err as { error?: { message?: string }; message?: string })?.error?.message ??
        (err as { message?: string })?.message ??
        'Sign in failed';
      this.error.set(message);
    } finally {
      this.busy.set(false);
    }
  }
}