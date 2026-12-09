import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FrameComponent, IconComponent } from '@plentywise/ui';
import { AuthService } from './auth.service';

@Component({
  selector: 'pw-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, FrameComponent, IconComponent],
  template: `
    <pw-frame product="Plentywise" workspace="Landlord">
      <nav pwNav aria-label="Primary">
        <p class="pw-nav-label">Platform</p>
        @if (auth.hasPermission('platform.tenants.view')) {
          <a routerLink="/tenants" routerLinkActive="is-active" ariaCurrentWhenActive="page" class="pw-nav-item">
            <pw-icon name="building" />
            <span>Tenants</span>
          </a>
        }
        @if (auth.hasPermission('platform.reports.view')) {
          <a routerLink="/reports" routerLinkActive="is-active" ariaCurrentWhenActive="page" class="pw-nav-item">
            <pw-icon name="search" />
            <span>Reports</span>
          </a>
        }
        @if (auth.hasPermission('platform.audit.view')) {
          <a routerLink="/audit" routerLinkActive="is-active" ariaCurrentWhenActive="page" class="pw-nav-item">
            <pw-icon name="bubble" />
            <span>Audit</span>
          </a>
        }
        @if (auth.hasPermission('platform.settings.view')) {
          <a routerLink="/settings" routerLinkActive="is-active" ariaCurrentWhenActive="page" class="pw-nav-item">
            <pw-icon name="book" />
            <span>Settings</span>
          </a>
        }
      </nav>
      <div pwFoot>
        <p>{{ auth.user()?.displayName || 'Signed in' }}</p>
        <button type="button" class="pw-button pw-button-secondary" (click)="logout()">Sign out</button>
      </div>
      <router-outlet />
    </pw-frame>
  `,
})
export class ShellComponent {
  readonly auth = inject(AuthService);

  logout() {
    void this.auth.logout();
  }
}
