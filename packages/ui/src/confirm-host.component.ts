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
      variant="dialog"
      dialogRole="alertdialog"
      describedBy="pw-confirm-message"
      size="sm"
      [closeOnBackdrop]="true"
      (closed)="confirm.dismiss()"
    >
      <div class="pw-modal-content">
        <p class="pw-confirm-message" id="pw-confirm-message">{{ confirm.state().message }}</p>
      </div>
      <div class="pw-modal-footer">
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
        margin: 0;
        color: var(--pw-secondary, #64748b);
        line-height: 1.55;
        font-size: 0.9375rem;
      }
    `,
  ],
})
export class ConfirmHostComponent {
  readonly confirm = inject(ConfirmService);
}
