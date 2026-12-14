import { Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';

export interface PageBreadcrumb {
  label: string;
  /** Router link when the crumb is navigable. */
  link?: string | unknown[];
  /** Custom action id; emits `crumbAction` instead of routing. */
  action?: string;
}

@Component({
  selector: 'pw-page-header',
  standalone: true,
  imports: [RouterLink],
  template: `
    <header class="pw-page-header">
      <div class="pw-page-header-main">
        @if (crumbs.length) {
          <nav class="pw-breadcrumbs" aria-label="Breadcrumb">
            <ol class="pw-breadcrumb-list">
              @for (crumb of crumbs; track $index; let last = $last) {
                <li class="pw-breadcrumb-item">
                  @if (!last) {
                    @if (crumb.action) {
                      <button
                        type="button"
                        class="pw-breadcrumb-link pw-breadcrumb-action"
                        (click)="crumbAction.emit(crumb.action)"
                      >
                        {{ crumb.label }}
                      </button>
                    } @else if (crumb.link) {
                      <a class="pw-breadcrumb-link" [routerLink]="crumb.link">{{ crumb.label }}</a>
                    } @else {
                      <span class="pw-breadcrumb-muted">{{ crumb.label }}</span>
                    }
                  } @else {
                    <span class="pw-breadcrumb-current" aria-current="page">{{ crumb.label }}</span>
                  }
                </li>
              }
            </ol>
          </nav>
        } @else if (brand) {
          <p class="pw-eyebrow">{{ brand }}</p>
        }
        <h1>{{ title }}</h1>
        @if (subtitle) {
          <p class="pw-subtitle">{{ subtitle }}</p>
        }
      </div>
      <div class="pw-page-header-actions">
        <ng-content />
      </div>
    </header>
  `,
})
export class PageHeaderComponent {
  @Input() brand = '';
  @Input({ required: true }) title!: string;
  @Input() subtitle = '';
  @Input() crumbs: PageBreadcrumb[] = [];
  @Output() readonly crumbAction = new EventEmitter<string>();
}
