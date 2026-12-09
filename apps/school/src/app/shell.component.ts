import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FrameComponent, IconComponent } from '@plentywise/ui';
import { AuthService } from './auth.service';

@Component({
  selector: 'pw-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, FrameComponent, IconComponent],
  template: `
    <pw-frame product="Plentywise" workspace="School">
      <nav pwNav aria-label="Primary">
        <p class="pw-nav-label">Workspace</p>
        <a routerLink="/" routerLinkActive="is-active" [routerLinkActiveOptions]="{ exact: true }" class="pw-nav-item">
          <pw-icon name="sun" />
          <span>Today</span>
        </a>
        @if (auth.hasPermission('organization.branches.view')) {
          <a routerLink="/branches" routerLinkActive="is-active" class="pw-nav-item">
            <pw-icon name="building" />
            <span>Branches</span>
          </a>
        }
        @if (auth.hasPermission('academics.structure.view') || auth.hasPermission('academics.classes.view')) {
          <a routerLink="/academics" routerLinkActive="is-active" class="pw-nav-item">
            <pw-icon name="book" />
            <span>Academics</span>
          </a>
        }
        @if (auth.hasPermission('students.records.view') || auth.hasPermission('students.admissions.view')) {
          <a routerLink="/people" routerLinkActive="is-active" class="pw-nav-item">
            <pw-icon name="people" />
            <span>Students</span>
          </a>
        }
        @if (auth.hasPermission('hr.staff.view')) {
          <a routerLink="/staff" routerLinkActive="is-active" class="pw-nav-item">
            <pw-icon name="heart" />
            <span>Staff</span>
          </a>
        }
        @if (
          auth.hasPermission('attendance.records.view') ||
          auth.hasPermission('fees.invoices.view') ||
          auth.hasPermission('fees.structures.view') ||
          auth.hasPermission('expenses.claims.view') ||
          auth.hasPermission('accounting.journals.view') ||
          auth.hasPermission('payroll.runs.view') ||
          auth.hasPermission('ops.inventory.view')
        ) {
          <a routerLink="/operations" routerLinkActive="is-active" class="pw-nav-item">
            <pw-icon name="card" />
            <span>Operations</span>
          </a>
        }
        @if (
          auth.hasPermission('exams.papers.view') ||
          auth.hasPermission('lms.courses.view') ||
          auth.hasPermission('islamiyyah.records.view') ||
          auth.hasPermission('comms.send') ||
          auth.hasPermission('offline.sync')
        ) {
          <a routerLink="/learning" routerLinkActive="is-active" class="pw-nav-item">
            <pw-icon name="book" />
            <span>Learning</span>
          </a>
        }
        @if (auth.hasPermission('reports.catalog.view') || auth.hasPermission('reports.run')) {
          <a routerLink="/reports" routerLinkActive="is-active" class="pw-nav-item">
            <pw-icon name="search" />
            <span>Reports</span>
          </a>
        }
        @if (auth.hasPermission('settings.values.view')) {
          <a routerLink="/settings" routerLinkActive="is-active" class="pw-nav-item">
            <pw-icon name="card" />
            <span>Settings</span>
          </a>
        }
      </nav>
      <div pwFoot>
        <p>{{ auth.user()?.displayName }}</p>
        <p>{{ auth.tenantHost() }}</p>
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
