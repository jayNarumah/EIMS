import { Component, inject } from '@angular/core';
import { ConfirmService } from './confirm.service';
import { ModalComponent } from './modal.component';

@Component({
  selector: 'pw-confirm-host',
  standalone: true,
  imports: [ModalComponent],
  template: `
    <pw-modal
      [open]="confirm.state().open"
      [title]="confirm.state().title"
      size="sm"
      [closeOnBackdrop]="true"
      (closed)="confirm.dismiss()"
    >
      <p class="pw-confirm-message">{{ confirm.state().message }}</p>
      <div class="pw-modal-actions">
        <button type="button" class="pw-button pw-button-secondary" (click)="confirm.dismiss()">
          {{ confirm.state().cancelLabel }}
        </button>
        <button
          type="button"
          class="pw-button"
          [class.pw-button-primary]="confirm.state().tone !== 'danger'"
          [class.pw-button-danger]="confirm.state().tone === 'danger'"
          (click)="confirm.accept()"
        >
          {{ confirm.state().confirmLabel }}
        </button>
      </div>
    </pw-modal>
  `,
  styles: [
    `
      .pw-confirm-message {
        margin: 0 0 0.35rem;
        color: var(--pw-secondary, #64748b);
        line-height: 1.5;
        font-size: 0.9375rem;
      }
    `,
  ],
})
export class ConfirmHostComponent {
  readonly confirm = inject(ConfirmService);
}
