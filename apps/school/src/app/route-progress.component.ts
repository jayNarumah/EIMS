import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
} from '@angular/router';
import { filter } from 'rxjs';

@Component({
  selector: 'pw-route-progress',
  standalone: true,
  template: `
    <div
      class="pw-route-progress"
      [class.is-active]="active()"
      [class.is-done]="done()"
      role="progressbar"
      [attr.aria-hidden]="!active()"
      [attr.aria-valuetext]="active() ? 'Loading page' : null"
    ></div>
  `,
})
export class RouteProgressComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly active = signal(false);
  readonly done = signal(false);
  private hideTimer: number | undefined;

  constructor() {
    this.router.events
      .pipe(
        filter(
          (event) =>
            event instanceof NavigationStart ||
            event instanceof NavigationEnd ||
            event instanceof NavigationCancel ||
            event instanceof NavigationError,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        if (event instanceof NavigationStart) {
          this.begin();
          return;
        }
        this.finish();
      });
  }

  private begin() {
    if (this.hideTimer) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = undefined;
    }
    this.done.set(false);
    this.active.set(true);
  }

  private finish() {
    if (!this.active()) {
      return;
    }
    this.done.set(true);
    this.hideTimer = window.setTimeout(() => {
      this.active.set(false);
      this.done.set(false);
      this.hideTimer = undefined;
    }, 260);
  }
}
