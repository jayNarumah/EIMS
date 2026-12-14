import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import {
  BrandingService,
  IconComponent,
  LoginShellComponent,
  PageHeaderComponent,
} from '@plentywise/ui';
import { AuthService } from './auth.service';
import { TenantBrandingLoader } from './tenant-branding.loader';

type LoginMode = 'parent' | 'student';

@Component({
  selector: 'pw-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, LoginShellComponent, PageHeaderComponent, IconComponent],
  template: `
    <pw-login-shell
      product="Plentywise"
      workspace="Family"
      [schoolName]="branding.branding().displayName"
      [markSrc]="branding.branding().logoMarkUrl"
      [logoSrc]="branding.branding().logoUrl"
      [subtitle]="shellSubtitle()"
    >
      <pw-page-header [title]="headerTitle()" [subtitle]="headerSubtitle()" />

      <div class="pw-login-mode" role="tablist" aria-label="Sign-in type">
        <button
          type="button"
          role="tab"
          class="pw-login-mode-btn"
          [class.is-active]="mode() === 'parent'"
          [attr.aria-selected]="mode() === 'parent'"
          (click)="setMode('parent')"
        >
          Parent
        </button>
        <button
          type="button"
          role="tab"
          class="pw-login-mode-btn"
          [class.is-active]="mode() === 'student'"
          [attr.aria-selected]="mode() === 'student'"
          (click)="setMode('student')"
        >
          Student
        </button>
      </div>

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
                placeholder="gusau-model.school.plentywise.local"
                (blur)="onHostBlur()"
              />
            </span>
          </label>

          @if (mode() === 'parent') {
            <label class="pw-field">
              <span>Email address</span>
              <span class="pw-field-control">
                <span class="pw-field-icon" aria-hidden="true"><pw-icon name="mail" /></span>
                <input
                  type="email"
                  formControlName="email"
                  autocomplete="username"
                  placeholder="parent@example.ng"
                />
              </span>
            </label>
          } @else {
            <label class="pw-field">
              <span>Admission number</span>
              <span class="pw-field-control">
                <span class="pw-field-icon" aria-hidden="true"><pw-icon name="people" /></span>
                <input
                  formControlName="admissionNumber"
                  autocomplete="username"
                  spellcheck="false"
                  placeholder="MPSG/2024/0142"
                />
              </span>
            </label>
          }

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
        <button
          class="pw-button pw-button-primary pw-button-block"
          type="submit"
          [disabled]="!canSubmit() || busy()"
        >
          {{ busy() ? 'Signing in…' : mode() === 'student' ? 'Student sign in' : 'Parent sign in' }}
        </button>
      </form>
    </pw-login-shell>
  `,
})
export class LoginPageComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly branding = inject(BrandingService);
  private readonly brandingLoader = inject(TenantBrandingLoader);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);
  readonly mode = signal<LoginMode>('parent');

  readonly form = this.fb.nonNullable.group({
    tenantHost: ['gusau-model.school.plentywise.local', Validators.required],
    email: ['', [Validators.email]],
    admissionNumber: [''],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  canSubmit() {
    const raw = this.form.getRawValue();
    if (!raw.tenantHost.trim() || this.form.controls.password.invalid) {
      return false;
    }
    if (this.mode() === 'parent') {
      return Boolean(raw.email.trim()) && !this.form.controls.email.errors;
    }
    return Boolean(raw.admissionNumber.trim());
  }

  ngOnInit() {
    void this.onHostBlur();
    this.applyModeValidators(this.mode());
  }

  setMode(next: LoginMode) {
    this.mode.set(next);
    this.error.set('');
    this.applyModeValidators(next);
  }

  shellSubtitle() {
    return this.mode() === 'student'
      ? 'Students sign in with admission number and password.'
      : 'Parents sign in with the email the school registered.';
  }

  headerTitle() {
    return this.mode() === 'student' ? 'Student sign in' : 'Welcome back';
  }

  headerSubtitle() {
    const school = this.branding.branding().displayName;
    if (this.mode() === 'student') {
      return school !== 'Plentywise'
        ? `Use your admission number for ${school}`
        : 'Use the admission number on your school ID card';
    }
    return school !== 'Plentywise'
      ? `Family access for ${school}`
      : 'Sign in with your school hostname and family email';
  }

  async onHostBlur() {
    const host = this.form.controls.tenantHost.value?.trim();
    if (!host) {
      return;
    }
    await this.brandingLoader.loadForHost(host);
  }

  async submit() {
    if (!this.canSubmit()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    const raw = this.form.getRawValue();
    try {
      await this.brandingLoader.loadForHost(raw.tenantHost);
      if (this.mode() === 'student') {
        await this.auth.loginAsStudent(raw.tenantHost, raw.admissionNumber.trim(), raw.password);
      } else {
        await this.auth.loginAsGuardian(raw.tenantHost, raw.email.trim(), raw.password);
      }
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

  private applyModeValidators(mode: LoginMode) {
    if (mode === 'parent') {
      this.form.controls.email.setValidators([Validators.required, Validators.email]);
      this.form.controls.admissionNumber.clearValidators();
      this.form.controls.admissionNumber.setValue('');
    } else {
      this.form.controls.admissionNumber.setValidators([Validators.required, Validators.minLength(2)]);
      this.form.controls.email.clearValidators();
      this.form.controls.email.setValue('');
    }
    this.form.controls.email.updateValueAndValidity({ emitEvent: false });
    this.form.controls.admissionNumber.updateValueAndValidity({ emitEvent: false });
  }
}
