import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ConfirmHostComponent, ConfirmService, FrameComponent, IconComponent } from '@plentywise/ui';
import { AuthService } from './auth.service';
import { filterLandlordNav } from './nav-catalog';

@Component({
  selector: 'pw-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, FrameComponent, IconComponent, ConfirmHostComponent],
  template: `
    <pw-confirm-host />
    <pw-frame product="Plentywise" [workspace]="auth.workspaceLabel()" [short]="shortNav()">
      <nav pwNav aria-label="Primary">
        @if (showNavLabel() && !shortNav()) {
          <p class="pw-nav-label">{{ navSectionLabel() }}</p>
        }
        @for (item of navItems(); track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="is-active"
            [routerLinkActiveOptions]="item.exact ? { exact: true } : { exact: false }"
            ariaCurrentWhenActive="page"
            class="pw-nav-item"
            [attr.data-tooltip]="item.label"
          >
            <pw-icon [name]="item.icon" />
            <span>{{ item.label }}</span>
          </a>
        }
      </nav>
      <div pwTopbar class="pw-topbar-account">
        <span class="pw-topbar-avatar" aria-hidden="true">{{ initials }}</span>
        <div class="pw-topbar-meta">
          <strong>{{ auth.user()?.displayName || 'Signed in' }}</strong>
          <span>{{ auth.user()?.email || auth.workspaceLabel() }}</span>
        </div>
        <button type="button" class="pw-topbar-action" (click)="logout()" aria-label="Sign out" title="Sign out">
          <pw-icon name="lock" />
        </button>
      </div>
      <router-outlet />
    </pw-frame>
  `,
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);

  readonly navItems = computed(() =>
    filterLandlordNav({
      hasPermission: (permission) => this.auth.hasPermission(permission),
      canOpenGovernment: () => this.auth.canOpenGovernment(),
      canOpenNgo: () => this.auth.canOpenNgo(),
    }),
  );

  readonly navCount = computed(() => this.navItems().length);

  /** Oversight desks with one or two destinations get a short floating rail. */
  readonly shortNav = computed(() => this.navCount() > 0 && this.navCount() <= 2);

  readonly showNavLabel = computed(() => this.navCount() > 0);

  readonly navSectionLabel = computed(() => {
    if (this.auth.hasPermission('platform.tenants.view')) {
      return 'Platform';
    }
    if (this.auth.canOpenGovernment() || this.auth.canOpenNgo()) {
      return 'Oversight';
    }
    return 'Workspace';
  });

  get initials() {
    const name = this.auth.user()?.displayName?.trim() || 'PO';
    const parts = name.split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase();
  }

  async logout() {
    const ok = await this.confirm.ask({
      title: 'Sign out?',
      message: 'You will need to sign in again to continue on the platform.',
      confirmLabel: 'Sign out',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    void this.auth.logout();
  }
}
