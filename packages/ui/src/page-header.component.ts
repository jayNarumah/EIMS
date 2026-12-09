import { Component, Input } from '@angular/core';

@Component({
  selector: 'pw-page-header',
  standalone: true,
  template: `
    <header class="pw-page-header">
      @if (brand) {
        <p class="pw-eyebrow">{{ brand }}</p>
      }
      <h1>{{ title }}</h1>
      @if (subtitle) {
        <p class="pw-subtitle">{{ subtitle }}</p>
      }
    </header>
  `,
})
export class PageHeaderComponent {
  @Input() brand = '';
  @Input({ required: true }) title!: string;
  @Input() subtitle = '';
}
