import { Component, Input, OnInit, booleanAttribute, signal } from '@angular/core';
import { ThemeToggleComponent } from './theme-toggle.component';

const SIDEBAR_COLLAPSED_KEY = 'pw-sidebar-collapsed';

@Component({
  selector: 'pw-frame',
  standalone: true,
  imports: [ThemeToggleComponent],
  template: `
    <div class="pw-app" [class.is-compact]="collapsed() && !short" [class.is-short]="short">
      <aside class="pw-sidebar" [attr.aria-label]="product + ' navigation'">
        <div class="pw-sidebar-brand">
          <img class="pw-logo-mark" src="/brand/plentywise-mark.svg" alt="" width="40" height="40" />
          <div class="pw-sidebar-copy">
            <strong class="pw-wordmark" aria-label="Plentywise">
              <span class="pw-wordmark-plenty">Plenty</span><span class="pw-wordmark-wise">wise</span>
            </strong>
            <span>{{ workspace }}</span>
          </div>
          @if (!short) {
            <button
              type="button"
              class="pw-sidebar-toggle"
              (click)="toggleCollapsed()"
              [attr.aria-expanded]="!collapsed()"
              [attr.aria-label]="collapsed() ? 'Expand sidebar' : 'Collapse sidebar'"
              [attr.title]="collapsed() ? 'Expand sidebar' : 'Collapse sidebar'"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                @if (collapsed()) {
                  <path d="M9 6.5 14.5 12 9 17.5" />
                } @else {
                  <path d="M15 6.5 9.5 12 15 17.5" />
                }
              </svg>
            </button>
          }
        </div>
        <div class="pw-nav">
          <ng-content select="[pwNav]" />
        </div>
        <div class="pw-sidebar-foot">
          <ng-content select="[pwFoot]" />
        </div>
      </aside>

      <div class="pw-main">
        <header class="pw-topbar">
          <div class="pw-topbar-start">
            <ng-content select="[pwTopbarStart]" />
          </div>
          <div class="pw-topbar-center">
            <ng-content select="[pwTopbarCenter]" />
          </div>
          <div class="pw-topbar-end">
            <pw-theme-toggle />
            <ng-content select="[pwTopbar]" />
          </div>
        </header>
        <div class="pw-stage">
          <ng-content />
        </div>
      </div>
    </div>
  `,
})
export class FrameComponent implements OnInit {
  @Input({ required: true }) product!: string;
  @Input({ required: true }) workspace!: string;
  /** Optional initial collapsed state before local preference is read. */
  @Input() compact = false;
  /**
   * Compact, content-height rail for desks with only one or two destinations
   * (e.g. ZSUBEB Government-only, Family Home-only).
   */
  @Input({ transform: booleanAttribute }) short = false;

  readonly collapsed = signal(false);

  ngOnInit() {
    if (this.short) {
      this.collapsed.set(false);
      return;
    }
    const stored = this.readStoredCollapsed();
    if (stored !== null) {
      this.collapsed.set(stored);
      return;
    }
    this.collapsed.set(this.compact);
  }

  toggleCollapsed() {
    if (this.short) {
      return;
    }
    const next = !this.collapsed();
    this.collapsed.set(next);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      /* ignore quota / private mode */
    }
  }

  private readStoredCollapsed(): boolean | null {
    try {
      const value = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (value === '1') return true;
      if (value === '0') return false;
    } catch {
      /* ignore */
    }
    return null;
  }
}
