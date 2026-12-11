import { Component, Input, booleanAttribute } from '@angular/core';

@Component({
  selector: 'pw-preloader',
  standalone: true,
  template: `
    <div
      class="pw-preloader"
      [class.is-overlay]="overlay"
      [class.is-inline]="!overlay"
      [class.is-compact]="compact"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div class="pw-preloader-mark" aria-hidden="true">
        <img src="/brand/plentywise-mark.svg" alt="" width="48" height="48" />
        <span class="pw-preloader-ring"></span>
      </div>
      @if (label) {
        <p class="pw-preloader-label">{{ label }}</p>
      }
    </div>
  `,
})
export class PreloaderComponent {
  @Input() label = 'Loading…';
  @Input({ transform: booleanAttribute }) overlay = false;
  @Input({ transform: booleanAttribute }) compact = false;
}
