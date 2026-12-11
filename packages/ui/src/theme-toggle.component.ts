import { Component, inject } from '@angular/core';
import { IconComponent } from './icon.component';
import { ThemeService } from './theme.service';

@Component({
  selector: 'pw-theme-toggle',
  standalone: true,
  imports: [IconComponent],
  template: `
    <button
      type="button"
      class="pw-theme-toggle"
      (click)="theme.toggle()"
      [attr.aria-label]="theme.isDark() ? 'Switch to light mode' : 'Switch to dark mode'"
      [attr.title]="theme.isDark() ? 'Switch to light mode' : 'Switch to dark mode'"
    >
      <pw-icon [name]="theme.isDark() ? 'sun' : 'moon'" />
    </button>
  `,
})
export class ThemeToggleComponent {
  readonly theme = inject(ThemeService);
}
