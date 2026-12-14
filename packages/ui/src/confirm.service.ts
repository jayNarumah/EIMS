import { Injectable, signal } from '@angular/core';

export type ConfirmTone = 'default' | 'danger' | 'warning';

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
}

interface ConfirmState extends ConfirmRequest {
  open: boolean;
  resolve: ((value: boolean) => void) | null;
}

const IDLE: ConfirmState = {
  open: false,
  title: '',
  message: '',
  confirmLabel: 'Confirm',
  cancelLabel: 'Cancel',
  tone: 'default',
  resolve: null,
};

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly state = signal<ConfirmState>(IDLE);

  ask(request: ConfirmRequest): Promise<boolean> {
    const current = this.state();
    if (current.open && current.resolve) {
      current.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      this.state.set({
        open: true,
        title: request.title,
        message: request.message,
        confirmLabel: request.confirmLabel || 'Confirm',
        cancelLabel: request.cancelLabel || 'Cancel',
        tone: request.tone || 'default',
        resolve,
      });
    });
  }

  accept() {
    this.finish(true);
  }

  dismiss() {
    this.finish(false);
  }

  private finish(value: boolean) {
    const current = this.state();
    const resolve = current.resolve;
    this.state.set(IDLE);
    resolve?.(value);
  }
}
