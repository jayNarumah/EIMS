import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api-base';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  permissions: string[];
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

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly userSignal = signal<AuthUser | null>(this.readStoredUser());
  private readonly tokenSignal = signal<string | null>(this.readStoredToken());
  private readonly tenantHostSignal = signal<string | null>(sessionStorage.getItem(TENANT_HOST_KEY));

  readonly user = this.userSignal.asReadonly();
  readonly token = this.tokenSignal.asReadonly();
  readonly tenantHost = this.tenantHostSignal.asReadonly();
  readonly isAuthenticated = computed(() => !!this.tokenSignal() && !!this.userSignal() && !!this.tenantHostSignal());

  hasPermission(permission: string): boolean {
    return this.userSignal()?.permissions.includes(permission) ?? false;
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
  }

  private clear() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(EXPIRES_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(TENANT_HOST_KEY);
    this.tokenSignal.set(null);
    this.userSignal.set(null);
    this.tenantHostSignal.set(null);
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
