import { Component, Input } from '@angular/core';

@Component({
  selector: 'pw-icon',
  standalone: true,
  template: `
    @switch (name) {
      @case ('building') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 20.5V7.2c0-.7.5-1.2 1.2-1.2H11v14.5" />
          <path d="M11 20.5V10h7.2c.7 0 1.3.6 1.3 1.3v9.2" />
          <path d="M3 20.5h18" />
          <path d="M6.5 9.5h2M6.5 13h2M6.5 16.5h2M14 13.2h3M14 16.5h3" />
        </svg>
      }
      @case ('sun') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3.25" />
          <path d="M12 3.5v1.8M12 18.7v1.8M3.5 12h1.8M18.7 12h1.8M6.1 6.1l1.2 1.2M16.7 16.7l1.2 1.2M17.9 6.1l-1.2 1.2M7.3 16.7l-1.2 1.2" />
        </svg>
      }
      @case ('people') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="3" />
          <path d="M5.8 19.2c.7-3.3 3-5 6.2-5s5.5 1.7 6.2 5" />
        </svg>
      }
      @case ('book') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6.5 5h11A1.5 1.5 0 0 1 19 6.5V19H8.2A2.2 2.2 0 0 0 6 21V7.2A2.2 2.2 0 0 1 8.2 5H6.5z" />
          <path d="M9.5 9h6M9.5 12.5h4.5" />
        </svg>
      }
      @case ('bubble') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6.4 16.6 4.7 19c-.35.45-.05 1.1.5 1.15 1.3.15 2.5-.2 3.3-.6 1 .4 2.15.6 3.5.6 4.3 0 7.8-2.9 7.8-6.6S16.3 6.9 12 6.9 4.2 9.85 4.2 13.55c0 1.15.38 2.2 1.05 3.05z" />
        </svg>
      }
      @case ('heart') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 19.2s-6.1-3.7-6.1-7.9C5.9 8.6 7.6 7.2 9.5 7.2c1.05 0 2 .5 2.5 1.35.5-.85 1.45-1.35 2.5-1.35 1.9 0 3.6 1.4 3.6 4.1 0 4.2-6.1 7.9-6.1 7.9z" />
        </svg>
      }
      @case ('card') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3.5" y="6" width="17" height="12" rx="2.2" />
          <path d="M3.5 10h17M7 14.5h4" />
        </svg>
      }
      @case ('home') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4.5 11.2 12 4.8l7.5 6.4" />
          <path d="M7 10.5V19h10v-8.5" />
        </svg>
      }
      @case ('search') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="5.5" />
          <path d="m15.4 15.4 4.1 4.1" />
        </svg>
      }
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        vertical-align: middle;
        line-height: 0;
      }
    `,
  ],
})
export class IconComponent {
  @Input({ required: true }) name!:
    | 'building'
    | 'sun'
    | 'people'
    | 'book'
    | 'bubble'
    | 'heart'
    | 'card'
    | 'home'
    | 'search';
}
