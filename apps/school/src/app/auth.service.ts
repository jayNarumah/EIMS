import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { browserTenantHost } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { InstitutionProfileService } from './institution-profile.service';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  permissions: string[];
  impersonation?: boolean;
}

interface LoginResponse {
  accessToken: string;
  expiresAt: string;
  user: AuthUser;
}

const TOKEN_KEY = 'pw.school.accessToken';
const EXPIRES_KEY = 'pw.school.expiresAt';
const USER_KEY = 'pw.school.user';
const TENANT_HOST_KEY = 'pw.school.tenantHost';
const IMPERSONATION_KEY = 'pw.school.impersonation';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly institution = inject(InstitutionProfileService);

  private readonly userSignal = signal<AuthUser | null>(this.readStoredUser());
  private readonly tokenSignal = signal<string | null>(this.readStoredToken());
  private readonly tenantHostSignal = signal<string | null>(sessionStorage.getItem(TENANT_HOST_KEY));

  readonly user = this.userSignal.asReadonly();
  readonly token = this.tokenSignal.asReadonly();
  readonly tenantHost = this.tenantHostSignal.asReadonly();
  readonly isAuthenticated = computed(() => !!this.tokenSignal() && !!this.userSignal() && !!this.tenantHostSignal());
  readonly isImpersonating = computed(
    () => Boolean(this.userSignal()?.impersonation) || sessionStorage.getItem(IMPERSONATION_KEY) === '1',
  );

  hasPermission(permission: string): boolean {
    return this.userSignal()?.permissions.includes(permission) ?? false;
  }

  /**
   * Bind session tenant host from the browser hostname when on a subdomain
   * or custom domain (e.g. model.localhost / school.example.com).
   */
  bindBrowserTenantHost(): string | null {
    const bound = browserTenantHost();
    if (!bound) {
      return null;
    }
    sessionStorage.setItem(TENANT_HOST_KEY, bound);
    this.tenantHostSignal.set(bound);
    return bound;
  }

  /** SEC-B13: exchange one-time code (from URL) for session token via POST. */
  async exchangeImpersonation(input: { code: string; tenantHost: string }): Promise<void> {
    const host = input.tenantHost.trim().toLowerCase();
    sessionStorage.setItem(TENANT_HOST_KEY, host);
    this.tenantHostSignal.set(host);
    const exchanged = await firstValueFrom(
      this.http.post<{ accessToken: string; expiresAt: string }>(
        `${API_BASE}/platform/impersonation/exchange`,
        { code: input.code },
      ),
    );
    sessionStorage.setItem(TOKEN_KEY, exchanged.accessToken);
    sessionStorage.setItem(EXPIRES_KEY, exchanged.expiresAt);
    sessionStorage.setItem(IMPERSONATION_KEY, '1');
    this.tokenSignal.set(exchanged.accessToken);
    const ok = await this.hydrate();
    if (!ok) {
      this.clear();
      throw new Error('Impersonation session could not be hydrated');
    }
    const user = this.userSignal();
    if (user) {
      const marked = { ...user, impersonation: true };
      this.userSignal.set(marked);
      sessionStorage.setItem(USER_KEY, JSON.stringify(marked));
    }
  }

  tenantHeaders(): HttpHeaders {
    const host = this.tenantHostSignal();
    let headers = new HttpHeaders();
    if (host) {
      headers = headers.set('X-Plentywise-Tenant-Host', host);
    }
    const token = this.tokenSignal();
    if (token) {
      headers = headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  }

  async login(tenantHost: string, email: string, password: string): Promise<void> {
    const host = tenantHost.trim().toLowerCase();
    const response = await firstValueFrom(
      this.http.post<LoginResponse>(
        `${API_BASE}/tenant/auth/login`,
        { email, password },
        { headers: { 'X-Plentywise-Tenant-Host': host } },
      ),
    );
    sessionStorage.setItem(TENANT_HOST_KEY, host);
    this.tenantHostSignal.set(host);
    this.persist(response);
  }

  async loginWithPasskey(tenantHost: string, email?: string): Promise<void> {
    const { startAuthentication, browserSupportsWebAuthn } = await import('@simplewebauthn/browser');
    if (!browserSupportsWebAuthn()) {
      throw new Error('This browser does not support passkeys');
    }
    const host = tenantHost.trim().toLowerCase();
    const headers = { 'X-Plentywise-Tenant-Host': host };
    const options = await firstValueFrom(
      this.http.post<Record<string, unknown>>(
        `${API_BASE}/tenant/auth/passkey/login/options`,
        { email: email?.trim() || undefined },
        { headers },
      ),
    );
    const assertion = await startAuthentication({ optionsJSON: options as never });
    const response = await firstValueFrom(
      this.http.post<LoginResponse>(
        `${API_BASE}/tenant/auth/passkey/login/verify`,
        { response: assertion },
        { headers },
      ),
    );
    sessionStorage.setItem(TENANT_HOST_KEY, host);
    this.tenantHostSignal.set(host);
    this.persist(response);
  }

  async registerPasskey(nickname?: string): Promise<void> {
    const { startRegistration, browserSupportsWebAuthn } = await import('@simplewebauthn/browser');
    if (!browserSupportsWebAuthn()) {
      throw new Error('This browser does not support passkeys');
    }
    const options = await firstValueFrom(
      this.http.post<Record<string, unknown>>(
        `${API_BASE}/tenant/auth/passkey/register/options`,
        {},
        { headers: this.tenantHeaders() },
      ),
    );
    const attestation = await startRegistration({ optionsJSON: options as never });
    await firstValueFrom(
      this.http.post(
        `${API_BASE}/tenant/auth/passkey/register/verify`,
        { response: attestation, nickname: nickname?.trim() || undefined },
        { headers: this.tenantHeaders() },
      ),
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
    >(`${API_BASE}/tenant/auth/passkey/credentials`, { headers: this.tenantHeaders() });
  }

  removePasskey(id: string) {
    return this.http.delete(`${API_BASE}/tenant/auth/passkey/credentials/${id}`, {
      headers: this.tenantHeaders(),
    });
  }

  async logout(): Promise<void> {
    try {
      if (this.tokenSignal() && this.tenantHostSignal()) {
        await firstValueFrom(
          this.http.post(`${API_BASE}/tenant/auth/logout`, {}, { headers: this.tenantHeaders() }),
        );
      }
    } catch {
      // clear local session anyway
    }
    this.clear();
    await this.router.navigateByUrl('/login');
  }

  async hydrate(): Promise<boolean> {
    if (!this.tokenSignal() || !this.tenantHostSignal()) {
      this.clear();
      return false;
    }
    try {
      const me = await firstValueFrom(
        this.http.get<AuthUser>(`${API_BASE}/tenant/auth/me`, { headers: this.tenantHeaders() }),
      );
      this.userSignal.set(me);
      sessionStorage.setItem(USER_KEY, JSON.stringify(me));
      await this.institution.refresh();
      return true;
    } catch {
      this.clear();
      return false;
    }
  }

  private persist(response: LoginResponse) {
    sessionStorage.setItem(TOKEN_KEY, response.accessToken);
    sessionStorage.setItem(EXPIRES_KEY, response.expiresAt);
    sessionStorage.setItem(USER_KEY, JSON.stringify(response.user));
    this.tokenSignal.set(response.accessToken);
    this.userSignal.set(response.user);
    void this.institution.refresh();
  }

  private clear() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(EXPIRES_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(TENANT_HOST_KEY);
    sessionStorage.removeItem(IMPERSONATION_KEY);
    this.tokenSignal.set(null);
    this.userSignal.set(null);
    this.tenantHostSignal.set(null);
    this.institution.clear();
  }

  private readStoredToken(): string | null {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const expiresAt = sessionStorage.getItem(EXPIRES_KEY);
    if (!token || !expiresAt || new Date(expiresAt) <= new Date()) {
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
