import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  OnChanges,
  Output,
  SimpleChanges,
  booleanAttribute,
} from '@angular/core';

@Component({
  selector: 'pw-modal',
  standalone: true,
  template: `
    @if (open) {
      <div class="pw-modal-root" role="presentation" (click)="onBackdrop($event)">
        <div
          class="pw-modal"
          [attr.data-size]="size"
          role="dialog"
          aria-modal="true"
          [attr.aria-labelledby]="titleId"
          [attr.aria-describedby]="subtitle ? subtitleId : null"
          (click)="$event.stopPropagation()"
        >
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
              aria-label="Close dialog"
              (click)="requestClose()"
            >
              ×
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
  private readonly uid = ModalComponent.nextId++;
  private lockedScroll = false;

  readonly titleId = `pw-modal-title-${this.uid}`;
  readonly subtitleId = `pw-modal-subtitle-${this.uid}`;

  @Input({ transform: booleanAttribute }) open = false;
  @Input({ required: true }) title!: string;
  @Input() subtitle = '';
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  @Input({ transform: booleanAttribute }) closeOnBackdrop = true;
  @Output() readonly closed = new EventEmitter<void>();

  ngOnChanges(changes: SimpleChanges) {
    if (changes['open']) {
      this.syncBodyLock(this.open);
    }
  }

  ngOnDestroy() {
    this.syncBodyLock(false);
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.open) {
      this.requestClose();
    }
  }

  onBackdrop(event: MouseEvent) {
    if (!this.closeOnBackdrop) {
      return;
    }
    if (event.target === event.currentTarget) {
      this.requestClose();
    }
  }

  requestClose() {
    this.closed.emit();
  }

  private syncBodyLock(shouldLock: boolean) {
    if (typeof document === 'undefined') {
      return;
    }
    if (shouldLock && !this.lockedScroll) {
      document.body.classList.add('pw-modal-open');
      this.lockedScroll = true;
    } else if (!shouldLock && this.lockedScroll) {
      document.body.classList.remove('pw-modal-open');
      this.lockedScroll = false;
    }
  }
}
