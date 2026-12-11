import { Component, Input, numberAttribute } from '@angular/core';

export type SkeletonPreset =
  | 'line'
  | 'block'
  | 'circle'
  | 'card'
  | 'row'
  | 'kpi'
  | 'list'
  | 'table'
  | 'panel'
  | 'dashboard'
  | 'report';

@Component({
  selector: 'pw-skeleton',
  standalone: true,
  template: `
    @switch (preset) {
      @case ('dashboard') {
        <div class="pw-skeleton-dashboard" aria-hidden="true">
          <div class="pw-skeleton-kpi-grid">
            @for (_ of count(4); track $index) {
              <div class="pw-skeleton pw-skeleton-kpi"></div>
            }
          </div>
          <div class="pw-skeleton-dash-main">
            <div class="pw-skeleton-panel">
              <div class="pw-skeleton pw-skeleton-line is-lg"></div>
              <div class="pw-skeleton pw-skeleton-line is-md"></div>
              <div class="pw-skeleton-stats">
                @for (_ of count(4); track $index) {
                  <div class="pw-skeleton pw-skeleton-block is-sm"></div>
                }
              </div>
              @for (_ of count(4); track $index) {
                <div class="pw-skeleton pw-skeleton-line"></div>
              }
            </div>
            <div class="pw-skeleton-panel">
              <div class="pw-skeleton pw-skeleton-line is-lg"></div>
              <div class="pw-skeleton pw-skeleton-line is-md"></div>
              <div class="pw-skeleton-qa-grid">
                @for (_ of count(6); track $index) {
                  <div class="pw-skeleton pw-skeleton-card"></div>
                }
              </div>
            </div>
          </div>
        </div>
      }
      @case ('list') {
        <div class="pw-skeletons" aria-hidden="true">
          @for (_ of count(rows); track $index) {
            <div class="pw-skeleton pw-skeleton-row"></div>
          }
        </div>
      }
      @case ('table') {
        <div class="pw-skeleton-table" aria-hidden="true">
          <div class="pw-skeleton pw-skeleton-line is-full"></div>
          @for (_ of count(rows); track $index) {
            <div class="pw-skeleton pw-skeleton-row is-table"></div>
          }
        </div>
      }
      @case ('panel') {
        <div class="pw-skeleton-panel" aria-hidden="true">
          <div class="pw-skeleton pw-skeleton-line is-lg"></div>
          <div class="pw-skeleton pw-skeleton-line is-md"></div>
          @for (_ of count(rows); track $index) {
            <div class="pw-skeleton pw-skeleton-line"></div>
          }
        </div>
      }
      @case ('report') {
        <div class="pw-skeleton-report" aria-hidden="true">
          <div class="pw-skeleton-stats">
            @for (_ of count(3); track $index) {
              <div class="pw-skeleton pw-skeleton-block is-sm"></div>
            }
          </div>
          @for (_ of count(rows); track $index) {
            <div class="pw-skeleton pw-skeleton-row is-table"></div>
          }
        </div>
      }
      @case ('kpi') {
        <div class="pw-skeleton pw-skeleton-kpi" aria-hidden="true"></div>
      }
      @case ('card') {
        <div class="pw-skeleton pw-skeleton-card" aria-hidden="true"></div>
      }
      @case ('row') {
        <div class="pw-skeleton pw-skeleton-row" aria-hidden="true"></div>
      }
      @case ('circle') {
        <div class="pw-skeleton pw-skeleton-circle" aria-hidden="true"></div>
      }
      @case ('block') {
        <div class="pw-skeleton pw-skeleton-block" aria-hidden="true"></div>
      }
      @default {
        <div
          class="pw-skeleton pw-skeleton-line"
          [class.is-lg]="size === 'lg'"
          [class.is-md]="size === 'md'"
          [class.is-sm]="size === 'sm'"
          [class.is-full]="size === 'full'"
          aria-hidden="true"
        ></div>
      }
    }
  `,
})
export class SkeletonComponent {
  @Input() preset: SkeletonPreset = 'line';
  @Input() size: 'sm' | 'md' | 'lg' | 'full' | '' = '';
  @Input({ transform: numberAttribute }) rows = 4;

  count(n: number) {
    return Array.from({ length: Math.max(1, n) });
  }
}
