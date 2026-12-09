import { Component, Input } from '@angular/core';

@Component({
  selector: 'pw-frame',
  standalone: true,
  template: `
    <div class="pw-app">
      <aside class="pw-sidebar pw-glass">
        <div class="pw-sidebar-brand">
          <span class="pw-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20V10" />
              <path d="M12 14.2C8.2 13.2 6.2 10 6.2 7.2 9.3 7.4 12 9.4 12 14.2z" />
              <path d="M12 12.2c3.6-.6 5.8-3.2 5.8-6-.3 3.2-2.6 5.6-5.8 6z" />
            </svg>
          </span>
          <div class="pw-sidebar-copy">
            <strong>{{ product }}</strong>
            <span>{{ workspace }}</span>
          </div>
        </div>
        <div class="pw-nav">
          <ng-content select="[pwNav]" />
        </div>
        <div class="pw-sidebar-foot">
          <ng-content select="[pwFoot]" />
        </div>
      </aside>
      <div class="pw-stage">
        <ng-content />
      </div>
    </div>
  `,
})
export class FrameComponent {
  @Input({ required: true }) product!: string;
  @Input({ required: true }) workspace!: string;
}
