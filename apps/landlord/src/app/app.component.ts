import { afterNextRender, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { dismissBootPreloader, ThemeService } from '@plentywise/ui';
import { RouteProgressComponent } from './route-progress.component';

@Component({
  selector: 'pw-root',
  standalone: true,
  imports: [RouterOutlet, RouteProgressComponent],
  template: `
    <pw-route-progress />
    <router-outlet />
  `,
})
export class AppComponent {
  /** Ensure theme preference is applied as soon as the app boots. */
  private readonly theme = inject(ThemeService);

  constructor() {
    afterNextRender(() => dismissBootPreloader());
  }
}
