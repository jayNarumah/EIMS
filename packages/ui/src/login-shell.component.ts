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
      <div class="pw-login-orb pw-login-orb-a" aria-hidden="true"></div>
      <div class="pw-login-orb pw-login-orb-b" aria-hidden="true"></div>

      <div class="pw-login-toolbar">
        <pw-theme-toggle />
      </div>

      <div class="pw-login-frame">
        <aside class="pw-login-brand" aria-label="Brand">
          <p class="pw-login-kicker">{{ kicker }}</p>
          <div class="pw-login-brand-mark">
            <img src="/brand/plentywise-mark.svg" alt="" width="72" height="72" />
          </div>
          <h1 class="pw-login-court-title">{{ courtTitle }}</h1>
          <p class="pw-login-tagline">{{ taglineText }}</p>
          <ul class="pw-login-features">
            @for (feature of features; track feature.title; let i = $index) {
              <li>
                <span class="pw-login-feature-index" aria-hidden="true">{{ i + 1 }}</span>
                <span>
                  <strong>{{ feature.title }}</strong>
                  <span class="pw-login-feature-copy">{{ feature.copy }}</span>
                </span>
              </li>
            }
          </ul>
          <p class="pw-login-locale">{{ workspace }}</p>
        </aside>

        <section class="pw-login-panel">
          <div class="pw-login-card">
            <header class="pw-login-card-header">
              <img class="pw-login-logo" src="/brand/plentywise-logo.svg" alt="Plentywise" width="180" height="56" />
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

  get kicker(): string {
    switch (this.workspace.toLowerCase()) {
      case 'school':
        return 'Campus operations';
      case 'family':
        return 'Family access';
      default:
        return 'Zamfara education';
    }
  }

  get courtTitle(): string {
    switch (this.workspace.toLowerCase()) {
      case 'school':
        return 'Plentywise School';
      case 'family':
        return 'Plentywise Family';
      default:
        return 'Plentywise';
    }
  }

  get taglineText(): string {
    if (this.subtitle.trim()) return this.subtitle;
    switch (this.workspace.toLowerCase()) {
      case 'school':
        return 'Attendance, exams, fees and records for your campus team.';
      case 'family':
        return 'Fees, results and notices for the children linked to your account.';
      default:
        return 'Jurisdiction reporting for UBEC, ZSUBEB and LGEA desks across Zamfara.';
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
          { title: 'Branch desks', copy: 'Work inside the campus you manage' },
          { title: 'Daily ops', copy: 'Attendance, fees and examinations' },
          { title: 'Accountable', copy: 'Every change leaves a clear trail' },
        ];
      case 'family':
        return [
          { title: 'Your children', copy: 'One login for linked profiles' },
          { title: 'School updates', copy: 'Fees, results and notices' },
          { title: 'Private', copy: 'Only what your school shares' },
        ];
      default:
        return [
          { title: 'Agency desks', copy: 'UBEC, ZSUBEB and local LGEAs' },
          { title: 'Scoped reporting', copy: 'Aggregates without personal records' },
          { title: 'Review ready', copy: 'Clear trails for oversight work' },
        ];
    }
  }
}
