import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ConfirmHostComponent, ConfirmService, FrameComponent, IconComponent } from '@plentywise/ui';
import { AuthService } from './auth.service';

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
        @if (auth.hasPermission('platform.tenants.view')) {
          <a
            routerLink="/schools"
            routerLinkActive="is-active"
            ariaCurrentWhenActive="page"
            class="pw-nav-item"
            data-tooltip="Schools"
          >
            <pw-icon name="building" />
            <span>Schools</span>
          </a>
        }
        @if (auth.hasPermission('platform.reports.view')) {
          <a
            routerLink="/reports"
            routerLinkActive="is-active"
            ariaCurrentWhenActive="page"
            class="pw-nav-item"
            data-tooltip="Reports"
          >
            <pw-icon name="chart" />
            <span>Reports</span>
          </a>
        }
        @if (auth.canOpenGovernment()) {
          <a
            routerLink="/gov"
            routerLinkActive="is-active"
            [routerLinkActiveOptions]="{ exact: true }"
            ariaCurrentWhenActive="page"
            class="pw-nav-item"
            data-tooltip="Government"
          >
            <pw-icon name="building" />
            <span>Government</span>
          </a>
          <a
            routerLink="/gov/reports"
            routerLinkActive="is-active"
            ariaCurrentWhenActive="page"
            class="pw-nav-item"
            data-tooltip="Generate report"
          >
            <pw-icon name="chart" />
            <span>Generate</span>
          </a>
        }
        @if (auth.canOpenNgo()) {
          <a
            routerLink="/ngo"
            routerLinkActive="is-active"
            [routerLinkActiveOptions]="{ exact: true }"
            ariaCurrentWhenActive="page"
            class="pw-nav-item"
            data-tooltip="NGO"
          >
            <pw-icon name="people" />
            <span>NGO</span>
          </a>
          <a
            routerLink="/ngo/reports"
            routerLinkActive="is-active"
            ariaCurrentWhenActive="page"
            class="pw-nav-item"
            data-tooltip="Generate report"
          >
            <pw-icon name="chart" />
            <span>Generate</span>
          </a>
        }
        @if (auth.hasPermission('platform.audit.view')) {
          <a
            routerLink="/audit"
            routerLinkActive="is-active"
            ariaCurrentWhenActive="page"
            class="pw-nav-item"
            data-tooltip="Audit"
          >
            <pw-icon name="bubble" />
            <span>Audit</span>
          </a>
        }
        @if (auth.hasPermission('platform.settings.view')) {
          <a
            routerLink="/settings"
            routerLinkActive="is-active"
            ariaCurrentWhenActive="page"
            class="pw-nav-item"
            data-tooltip="Settings"
          >
            <pw-icon name="book" />
            <span>Settings</span>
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

  readonly navCount = computed(() => {
    let count = 0;
    if (this.auth.hasPermission('platform.tenants.view')) count += 1;
    if (this.auth.hasPermission('platform.reports.view')) count += 1;
    if (this.auth.canOpenGovernment()) count += 2;
    if (this.auth.canOpenNgo()) count += 2;
    if (this.auth.hasPermission('platform.audit.view')) count += 1;
    if (this.auth.hasPermission('platform.settings.view')) count += 1;
    return count;
  });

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
