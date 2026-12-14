import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api-base';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  permissions: string[];
  oversightSurfaces?: Array<'government' | 'ngo'>;
}

interface LoginResponse {
  accessToken?: string;
  expiresAt?: string;
  user?: AuthUser;
  mfaRequired?: boolean;
  mfaToken?: string;
}

const TOKEN_KEY = 'pw.landlord.accessToken';
const EXPIRES_KEY = 'pw.landlord.expiresAt';
const USER_KEY = 'pw.landlord.user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly userSignal = signal<AuthUser | null>(this.readStoredUser());
  private readonly tokenSignal = signal<string | null>(this.readStoredToken());

  readonly user = this.userSignal.asReadonly();
  readonly token = this.tokenSignal.asReadonly();
  readonly isAuthenticated = computed(() => !!this.tokenSignal() && !!this.userSignal());

  hasPermission(permission: string): boolean {
    return this.userSignal()?.permissions.includes(permission) ?? false;
  }

  hasAnyPermission(...permissions: string[]): boolean {
    return permissions.some((permission) => this.hasPermission(permission));
  }

  hasOversightSurface(surface: 'government' | 'ngo'): boolean {
    return this.userSignal()?.oversightSurfaces?.includes(surface) ?? false;
  }

  canOpenGovernment(): boolean {
    return this.hasPermission('oversight.reports.view') && this.hasOversightSurface('government');
  }

  canOpenNgo(): boolean {
    return this.hasPermission('oversight.reports.view') && this.hasOversightSurface('ngo');
  }

  homePath(): string {
    if (this.hasPermission('platform.tenants.view')) {
      return '/schools';
    }
    if (this.canOpenGovernment()) {
      return '/gov';
    }
    if (this.canOpenNgo()) {
      return '/ngo';
    }
    if (this.hasPermission('platform.reports.view')) {
      return '/reports';
    }
    if (this.hasPermission('platform.audit.view')) {
      return '/audit';
    }
    if (this.hasPermission('platform.settings.view')) {
      return '/settings';
    }
    return '/login';
  }

  workspaceLabel(): string {
    if (this.canOpenGovernment() && !this.canOpenNgo() && !this.hasPermission('platform.tenants.view')) {
      return 'UBE desk';
    }
    if (this.canOpenNgo() && !this.canOpenGovernment() && !this.hasPermission('platform.tenants.view')) {
      return 'NGO desk';
    }
    if (this.hasPermission('platform.tenants.view')) {
      return 'Platform';
    }
    return 'Education';
  }

  async login(
    email: string,
    password: string,
  ): Promise<{ mfaRequired: false } | { mfaRequired: true; mfaToken: string }> {
    const response = await firstValueFrom(
      this.http.post<LoginResponse>(`${API_BASE}/platform/auth/login`, { email, password }),
    );
    if (response.mfaRequired && response.mfaToken) {
      return { mfaRequired: true, mfaToken: response.mfaToken };
    }
    if (!response.accessToken || !response.user) {
      throw new Error('Unexpected login response');
    }
    this.persist(response as Required<Pick<LoginResponse, 'accessToken' | 'expiresAt' | 'user'>>);
    return { mfaRequired: false };
  }

  async verifyMfa(mfaToken: string, code: string): Promise<void> {
    const response = await firstValueFrom(
      this.http.post<LoginResponse>(`${API_BASE}/platform/auth/mfa/verify`, { mfaToken, code }),
    );
    if (!response.accessToken || !response.user) {
      throw new Error('MFA verification failed');
    }
    this.persist(response as Required<Pick<LoginResponse, 'accessToken' | 'expiresAt' | 'user'>>);
  }

  async loginWithPasskey(email?: string): Promise<void> {
    const { startAuthentication, browserSupportsWebAuthn } = await import('@simplewebauthn/browser');
    if (!browserSupportsWebAuthn()) {
      throw new Error('This browser does not support passkeys');
    }
    const options = await firstValueFrom(
      this.http.post<Record<string, unknown>>(`${API_BASE}/platform/auth/passkey/login/options`, {
        email: email?.trim() || undefined,
      }),
    );
    const assertion = await startAuthentication({ optionsJSON: options as never });
    const response = await firstValueFrom(
      this.http.post<LoginResponse>(`${API_BASE}/platform/auth/passkey/login/verify`, {
        response: assertion,
      }),
    );
    if (!response.accessToken || !response.user) {
      throw new Error('Passkey sign-in failed');
    }
    this.persist(response as Required<Pick<LoginResponse, 'accessToken' | 'expiresAt' | 'user'>>);
  }

  async registerPasskey(nickname?: string): Promise<void> {
    const { startRegistration, browserSupportsWebAuthn } = await import('@simplewebauthn/browser');
    if (!browserSupportsWebAuthn()) {
      throw new Error('This browser does not support passkeys');
    }
    const options = await firstValueFrom(
      this.http.post<Record<string, unknown>>(`${API_BASE}/platform/auth/passkey/register/options`, {}),
    );
    const attestation = await startRegistration({ optionsJSON: options as never });
    await firstValueFrom(
      this.http.post(`${API_BASE}/platform/auth/passkey/register/verify`, {
        response: attestation,
        nickname: nickname?.trim() || undefined,
      }),
    );
  }

  listPasskeys() {
    return this.http.get<
      Array<{
        id: string;
        nickname: string | null;
        deviceType: string | null;
        backedUp: boolean;
        createdAt: string;
        lastUsedAt: string | null;
      }>
    >(`${API_BASE}/platform/auth/passkey/credentials`);
  }

  removePasskey(id: string) {
    return this.http.delete(`${API_BASE}/platform/auth/passkey/credentials/${id}`);
  }

  async logout(): Promise<void> {
    const token = this.tokenSignal();
    try {
      if (token) {
        await firstValueFrom(this.http.post(`${API_BASE}/platform/auth/logout`, {}));
      }
    } catch {
      // Ignore network errors on logout; clear local session anyway.
    }
    this.clear();
    await this.router.navigateByUrl('/login');
  }

  async hydrate(): Promise<boolean> {
    const token = this.tokenSignal();
    if (!token) {
      this.clear();
      return false;
    }
    try {
      const me = await firstValueFrom(this.http.get<AuthUser>(`${API_BASE}/platform/auth/me`));
      this.userSignal.set(me);
      sessionStorage.setItem(USER_KEY, JSON.stringify(me));
      return true;
    } catch {
      this.clear();
      return false;
    }
  }

  private persist(response: { accessToken: string; expiresAt: string; user: AuthUser }) {
    sessionStorage.setItem(TOKEN_KEY, response.accessToken);
    sessionStorage.setItem(EXPIRES_KEY, response.expiresAt);
    sessionStorage.setItem(USER_KEY, JSON.stringify(response.user));
    this.tokenSignal.set(response.accessToken);
    this.userSignal.set(response.user);
  }

  private clear() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(EXPIRES_KEY);
    sessionStorage.removeItem(USER_KEY);
    this.tokenSignal.set(null);
    this.userSignal.set(null);
  }

  private readStoredToken(): string | null {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const expiresAt = sessionStorage.getItem(EXPIRES_KEY);
    if (!token || !expiresAt) {
      return null;
    }
    if (new Date(expiresAt) <= new Date()) {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(EXPIRES_KEY);
      sessionStorage.removeItem(USER_KEY);
      return null;
    }
    return token;
  }

  private readStoredUser(): AuthUser | null {
    const raw = sessionStorage.getItem(USER_KEY);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as AuthUser;
    } catch {
      return null;
    }
  }
}
