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
      @case ('moon') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M18.5 14.2A7.2 7.2 0 0 1 9.8 5.5 7.4 7.4 0 1 0 18.5 14.2z" />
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
      @case ('mail') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
          <path d="m4.2 7.2 7.8 5.4 7.8-5.4" />
        </svg>
      }
      @case ('lock') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
          <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
        </svg>
      }
      @case ('eye') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2.8 12s3.4-6 9.2-6 9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z" />
          <circle cx="12" cy="12" r="2.4" />
        </svg>
      }
      @case ('eye-off') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m4 4 16 16" />
          <path d="M9.9 9.9A2.9 2.9 0 0 0 12 14.9c.5 0 1-.1 1.4-.4" />
          <path d="M7.1 7.3C4.5 8.8 2.8 12 2.8 12s3.4 6 9.2 6c1.7 0 3.2-.4 4.5-1" />
          <path d="M14.1 5.4C13.4 5.1 12.7 5 12 5c-5.8 0-9.2 6-9.2 6a17 17 0 0 0 2.2 2.8" />
          <path d="M16.8 16.5A9.7 9.7 0 0 0 21.2 12s-1.4-2.5-3.7-4.2" />
        </svg>
      }
      @case ('chart') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 19.5V5" />
          <path d="M4 19.5h16" />
          <path d="M8.5 15.5v-4" />
          <path d="M12.5 15.5V8" />
          <path d="M16.5 15.5v-6.5" />
        </svg>
      }
      @case ('monitor') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3.5" y="4.5" width="17" height="12" rx="2" />
          <path d="M8 20h8M12 16.5V20" />
        </svg>
      }
      @case ('bell') {
        <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6.5 17.5h11" />
          <path d="M7.2 17.5V11a4.8 4.8 0 1 1 9.6 0v6.5" />
          <path d="M10.2 17.5a1.8 1.8 0 0 0 3.6 0" />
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
    | 'moon'
    | 'people'
    | 'book'
    | 'bubble'
    | 'heart'
    | 'card'
    | 'home'
    | 'search'
    | 'mail'
    | 'lock'
    | 'eye'
    | 'eye-off'
    | 'chart'
    | 'monitor'
    | 'bell';
}
