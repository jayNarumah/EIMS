import { afterNextRender, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { dismissBootPreloader, ThemeService } from '@plentywise/ui';
import { RouteProgressComponent } from './route-progress.component';
import { TenantBrandingLoader } from './tenant-branding.loader';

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
  private readonly theme = inject(ThemeService);
  private readonly brandingLoader = inject(TenantBrandingLoader);

  constructor() {
    afterNextRender(() => {
      void this.brandingLoader.refreshFromSession().finally(() => dismissBootPreloader());
    });
  }
}
