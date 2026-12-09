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
}

interface LoginResponse {
  accessToken: string;
  expiresAt: string;
  user: AuthUser;
}

const TOKEN_KEY = 'pw.government.accessToken';
const EXPIRES_KEY = 'pw.government.expiresAt';
const USER_KEY = 'pw.government.user';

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

  async login(email: string, password: string): Promise<void> {
    const response = await firstValueFrom(
      this.http.post<LoginResponse>(`${API_BASE}/platform/auth/login`, { email, password }),
    );
    this.persist(response);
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