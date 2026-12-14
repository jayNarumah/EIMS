import { Component, Input } from '@angular/core';
import { ThemeToggleComponent } from './theme-toggle.component';

@Component({
  selector: 'pw-login-shell',
  standalone: true,
  imports: [ThemeToggleComponent],
  template: `
    <div class="pw-login-shell">
      <div class="pw-login-bg" aria-hidden="true"></div>
      <div class="pw-login-overlay" aria-hidden="true"></div>
      <div class="pw-login-veil" aria-hidden="true"></div>

      <div class="pw-login-toolbar">
        <pw-theme-toggle />
      </div>

      <div class="pw-login-frame">
        <aside class="pw-login-brand" aria-label="Brand">
          <div class="pw-login-brand-top">
            <img
              class="pw-login-seal-img"
              [src]="markSrc"
              alt=""
              width="56"
              height="56"
            />
            <p class="pw-login-kicker">{{ kicker }}</p>
          </div>
          <h1 class="pw-login-court-title">{{ brandTitle }}</h1>
          <p class="pw-login-workspace">{{ workspaceLabel }}</p>
          <p class="pw-login-tagline">{{ taglineText }}</p>
          <ul class="pw-login-features">
            @for (feature of features; track feature.title) {
              <li>
                <strong>{{ feature.title }}</strong>
                <span class="pw-login-feature-copy">{{ feature.copy }}</span>
              </li>
            }
          </ul>
        </aside>

        <section class="pw-login-panel">
          <div class="pw-login-card">
            <header class="pw-login-card-header">
              <img
                class="pw-login-logo"
                [src]="logoSrc"
                [alt]="brandTitle"
                width="160"
                height="48"
              />
              <p class="pw-login-card-kicker">{{ workspace }} portal</p>
              <ng-content select="pw-page-header" />
            </header>
            <ng-content />
            <p class="pw-login-help">
              Need access?
              <span>{{ helpHint }}</span>
            </p>
          </div>
        </section>
      </div>
    </div>
  `,
})
export class LoginShellComponent {
  @Input({ required: true }) product!: string;
  @Input({ required: true }) workspace!: string;
  @Input() subtitle = '';
  @Input() markSrc = '/brand/plentywise-mark.svg';
  @Input() logoSrc = '/brand/plentywise-logo.svg';
  /** Optional school display name; when set, becomes the hero title. */
  @Input() schoolName = '';

  get brandTitle(): string {
    return this.schoolName.trim() || this.product;
  }

  get kicker(): string {
    switch (this.workspace.toLowerCase()) {
      case 'school':
        return 'School operations';
      case 'family':
        return 'Family access';
      default:
        return 'Education oversight';
    }
  }

  get workspaceLabel(): string {
    if (this.schoolName.trim()) {
      switch (this.workspace.toLowerCase()) {
        case 'school':
          return 'Staff portal';
        case 'family':
          return 'Family portal';
        default:
          return this.workspace;
      }
    }
    switch (this.workspace.toLowerCase()) {
      case 'school':
        return 'School workspace';
      case 'family':
        return 'Family workspace';
        default:
        return this.workspace.trim() ? `${this.workspace} oversight` : 'Education oversight';
    }
  }

  get taglineText(): string {
    if (this.subtitle.trim()) {
      return this.subtitle;
    }
    switch (this.workspace.toLowerCase()) {
      case 'school':
        return 'Attendance, exams, fees and records for your campus team.';
      case 'family':
        return 'Fees, results and notices for the children linked to your account.';
      default:
        return 'Jurisdiction reporting for ministry, basic-education board and local education authority desks.';
    }
  }

  get helpHint(): string {
    switch (this.workspace.toLowerCase()) {
      case 'school':
        return 'Ask your school administrator.';
      case 'family':
        return 'Ask your school front desk.';
      default:
        return 'Ask your ZSUBEB ICT desk officer.';
    }
  }

  get features(): Array<{ title: string; copy: string }> {
    switch (this.workspace.toLowerCase()) {
      case 'school':
        return [
          { title: 'Campus desks', copy: 'Work inside the branch you manage' },
          { title: 'Daily operations', copy: 'Attendance, fees and examinations' },
          { title: 'Clear audit trail', copy: 'Every change is attributable' },
        ];
      case 'family':
        return [
          { title: 'Linked children', copy: 'One login for verified profiles' },
          { title: 'School updates', copy: 'Fees, results and notices' },
          { title: 'Private by design', copy: 'Only what your school shares' },
        ];
      default:
        return [
          { title: 'Agency desks', copy: 'Federal MoE through local LGEAs' },
          { title: 'Scoped reporting', copy: 'Aggregates without personal records' },
          { title: 'Review ready', copy: 'Rates and coverage for oversight' },
        ];
    }
  }
}
