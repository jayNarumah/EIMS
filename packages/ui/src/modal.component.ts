import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  booleanAttribute,
} from '@angular/core';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

@Component({
  selector: 'pw-modal',
  standalone: true,
  template: `
    @if (open) {
      <div
        #rootEl
        class="pw-modal-root"
        [class.pw-form-sheet]="!isDialog"
        [attr.data-variant]="variant"
        [attr.role]="isDialog ? 'presentation' : 'region'"
        [attr.aria-modal]="isDialog ? 'true' : null"
        [attr.aria-labelledby]="isDialog ? null : titleId"
        [attr.aria-describedby]="isDialog ? null : descriptionId"
        (mousedown)="onBackdropMouseDown($event)"
        (click)="onBackdropClick($event)"
      >
        <div
          #dialogEl
          class="pw-modal"
          [class.pw-form-sheet-card]="!isDialog"
          [attr.data-variant]="variant"
          [attr.data-size]="size"
          [attr.role]="isDialog ? dialogRole : null"
          [attr.aria-modal]="isDialog ? 'true' : null"
          tabindex="-1"
          [attr.aria-labelledby]="titleId"
          [attr.aria-describedby]="descriptionId"
          (click)="$event.stopPropagation()"
          (mousedown)="$event.stopPropagation()"
        >
          <div class="pw-modal-accent" aria-hidden="true"></div>
          <header class="pw-modal-head">
            <div class="pw-modal-head-copy">
              <h2 [id]="titleId">{{ title }}</h2>
              @if (subtitle) {
                <p [id]="subtitleId">{{ subtitle }}</p>
              }
            </div>
            <button
              type="button"
              class="pw-modal-close"
              aria-label="Close"
              (click)="requestClose()"
            >
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none">
                <path
                  d="M5 5l10 10M15 5L5 15"
                  stroke="currentColor"
                  stroke-width="1.75"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </header>
          <div class="pw-modal-body">
            <ng-content />
          </div>
        </div>
      </div>
    }
  `,
})
export class ModalComponent implements OnChanges, OnDestroy {
  private static nextId = 0;
  private static readonly stack: ModalComponent[] = [];
  private static scrollLockCount = 0;
  private static previousBodyOverflow = '';
  private static previousBodyPaddingRight = '';

  private readonly uid = ModalComponent.nextId++;
  private lockedScroll = false;
  private registered = false;
  private restoreFocusEl: HTMLElement | null = null;
  private focusTimer: ReturnType<typeof setTimeout> | null = null;
  private backdropMouseDown = false;

  readonly titleId = `pw-modal-title-${this.uid}`;
  readonly subtitleId = `pw-modal-subtitle-${this.uid}`;

  @ViewChild('dialogEl') dialogEl?: ElementRef<HTMLElement>;
  @ViewChild('rootEl') rootEl?: ElementRef<HTMLElement>;

  @Input({ transform: booleanAttribute }) open = false;
  @Input({ required: true }) title!: string;
  @Input() subtitle = '';
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  /**
   * `panel` (default): in-page form sheet — visible in normal page flow.
   * `dialog`: overlay interrupt (confirms).
   */
  @Input() variant: 'panel' | 'dialog' = 'panel';
  @Input() dialogRole: 'dialog' | 'alertdialog' = 'dialog';
  @Input() describedBy: string | null = null;
  @Input({ transform: booleanAttribute }) closeOnBackdrop = true;
  @Input({ transform: booleanAttribute }) focusBody = true;
  @Output() readonly closed = new EventEmitter<void>();

  get descriptionId(): string | null {
    if (this.describedBy) {
      return this.describedBy;
    }
    return this.subtitle ? this.subtitleId : null;
  }

  get isDialog() {
    return this.variant === 'dialog';
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!changes['open']) {
      return;
    }
    if (this.open) {
      this.activate();
    } else {
      this.deactivate();
    }
  }

  ngOnDestroy() {
    this.deactivate();
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent) {
    if (!this.open || !this.isTopmost()) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.requestClose();
      return;
    }

    if (this.isDialog && event.key === 'Tab') {
      this.trapFocus(event);
    }
  }

  onBackdropMouseDown(event: MouseEvent) {
    if (!this.isDialog) {
      return;
    }
    this.backdropMouseDown = event.target === event.currentTarget;
  }

  onBackdropClick(event: MouseEvent) {
    if (!this.isDialog) {
      return;
    }
    const startedOnBackdrop = this.backdropMouseDown;
    this.backdropMouseDown = false;
    if (!this.closeOnBackdrop || !this.isTopmost() || !startedOnBackdrop) {
      return;
    }
    if (event.target === event.currentTarget) {
      this.requestClose();
    }
  }

  requestClose() {
    this.closed.emit();
  }

  private activate() {
    if (typeof document === 'undefined') {
      return;
    }
    if (!this.registered) {
      const active = document.activeElement;
      this.restoreFocusEl =
        active instanceof HTMLElement && active !== document.body ? active : null;
      ModalComponent.stack.push(this);
      this.registered = true;
    }
    if (this.isDialog) {
      this.syncBodyLock(true);
    }
    this.scheduleInitialFocus();
  }

  private deactivate() {
    if (this.focusTimer != null) {
      clearTimeout(this.focusTimer);
      this.focusTimer = null;
    }

    if (this.registered) {
      const idx = ModalComponent.stack.indexOf(this);
      if (idx >= 0) {
        ModalComponent.stack.splice(idx, 1);
      }
      this.registered = false;
    }
    if (this.lockedScroll) {
      this.syncBodyLock(false);
    }

    const restore = this.restoreFocusEl;
    this.restoreFocusEl = null;
    if (restore && typeof document !== 'undefined' && document.contains(restore)) {
      queueMicrotask(() => {
        try {
          restore.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
      });
    }
  }

  private isTopmost() {
    const stack = ModalComponent.stack;
    return stack.length > 0 && stack[stack.length - 1] === this;
  }

  private scheduleInitialFocus() {
    if (this.focusTimer != null) {
      clearTimeout(this.focusTimer);
    }
    this.focusTimer = setTimeout(() => {
      this.focusTimer = null;
      this.syncStackLayer();
      this.revealPanel();
      this.focusInitial();
    }, 0);
  }

  private revealPanel() {
    const root = this.rootEl?.nativeElement;
    if (!root || this.isDialog) {
      return;
    }
    root.scrollTop = 0;
  }

  private syncStackLayer() {
    const root = this.rootEl?.nativeElement;
    if (!root || !this.isDialog) {
      return;
    }
    const idx = ModalComponent.stack.indexOf(this);
    root.style.zIndex = String(200 + Math.max(0, idx));
  }

  private focusInitial() {
    const dialog = this.dialogEl?.nativeElement;
    if (!dialog) {
      return;
    }

    const body = dialog.querySelector('.pw-modal-body');
    let target: HTMLElement | null = null;

    if (this.focusBody && body) {
      target = this.firstFocusable(body);
    }
    if (!target) {
      target = this.firstFocusable(dialog);
    }

    if (target) {
      target.focus({ preventScroll: true });
    } else {
      dialog.focus({ preventScroll: true });
    }
  }

  private trapFocus(event: KeyboardEvent) {
    const dialog = this.dialogEl?.nativeElement;
    if (!dialog) {
      return;
    }

    const focusables = this.focusableElements(dialog);
    if (focusables.length === 0) {
      event.preventDefault();
      dialog.focus({ preventScroll: true });
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
      return;
    }

    if (active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  }

  private firstFocusable(root: ParentNode): HTMLElement | null {
    return this.focusableElements(root)[0] ?? null;
  }

  private focusableElements(root: ParentNode): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
      if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') {
        return false;
      }
      if (el.tabIndex < 0) {
        return false;
      }
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
      return el.getClientRects().length > 0;
    });
  }

  private syncBodyLock(shouldLock: boolean) {
    if (typeof document === 'undefined') {
      return;
    }

    if (shouldLock && !this.lockedScroll) {
      if (ModalComponent.scrollLockCount === 0) {
        const body = document.body;
        const scrollbar = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
        ModalComponent.previousBodyOverflow = body.style.overflow;
        ModalComponent.previousBodyPaddingRight = body.style.paddingRight;
        body.classList.add('pw-modal-open');
        body.style.overflow = 'hidden';
        if (scrollbar > 0) {
          body.style.paddingRight = `${scrollbar}px`;
        }
      }
      ModalComponent.scrollLockCount += 1;
      this.lockedScroll = true;
      return;
    }

    if (!shouldLock && this.lockedScroll) {
      ModalComponent.scrollLockCount = Math.max(0, ModalComponent.scrollLockCount - 1);
      this.lockedScroll = false;
      if (ModalComponent.scrollLockCount === 0) {
        const body = document.body;
        body.classList.remove('pw-modal-open');
        body.style.overflow = ModalComponent.previousBodyOverflow;
        body.style.paddingRight = ModalComponent.previousBodyPaddingRight;
        ModalComponent.previousBodyOverflow = '';
        ModalComponent.previousBodyPaddingRight = '';
      }
    }
  }
}
