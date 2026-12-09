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
        brand="Family"
        title="Sign in"
        subtitle="Use your school hostname and the credentials issued by the school."
      />
      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }
      <form class="pw-form pw-glass" [formGroup]="form" (ngSubmit)="submit()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>School hostname</span>
            <input formControlName="tenantHost" autocomplete="off" spellcheck="false" placeholder="alhikmah.school.plentywise.local" />
          </label>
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
})
export class LoginPageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly busy = signal(false);
  readonly error = signal('');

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
