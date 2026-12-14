import { Injectable } from '@angular/core';
import PaystackPop from '@paystack/inline-js';

export interface PaystackCheckoutSession {
  accessCode?: string | null;
  reference: string;
  authorizationUrl?: string | null;
  publicKey?: string | null;
}

export type PaystackCheckoutOutcome =
  | { status: 'success'; reference: string }
  | { status: 'redirected'; reference: string }
  | { status: 'cancelled'; reference: string }
  | { status: 'error'; reference: string; message: string };

/**
 * Official Paystack InlineJS wrapper for Angular portals.
 * Prefer server-initialized access codes via resumeTransaction.
 */
@Injectable({ providedIn: 'root' })
export class PaystackCheckoutService {
  open(session: PaystackCheckoutSession): Promise<PaystackCheckoutOutcome> {
    const reference = session.reference?.trim();
    if (!reference) {
      return Promise.resolve({
        status: 'error',
        reference: '',
        message: 'Payment reference is missing',
      });
    }

    const accessCode = session.accessCode?.trim();
    if (!accessCode) {
      const url = session.authorizationUrl?.trim();
      if (url) {
        window.location.assign(url);
        return Promise.resolve({ status: 'redirected', reference });
      }
      return Promise.resolve({
        status: 'error',
        reference,
        message: 'Paystack access code was not returned',
      });
    }

    return new Promise((resolve) => {
      const fallbackRedirect = () => {
        const url = session.authorizationUrl?.trim();
        if (url) {
          window.location.assign(url);
          resolve({ status: 'redirected', reference });
          return true;
        }
        return false;
      };

      try {
        const popup = new PaystackPop();
        popup.resumeTransaction(accessCode, {
          onSuccess: (transaction) => {
            resolve({
              status: 'success',
              reference: String(transaction?.reference || reference),
            });
          },
          onCancel: () => resolve({ status: 'cancelled', reference }),
          onError: (error) => {
            if (fallbackRedirect()) {
              return;
            }
            resolve({
              status: 'error',
              reference,
              message: error?.message?.trim() || 'Paystack checkout failed',
            });
          },
        });
      } catch (error) {
        if (fallbackRedirect()) {
          return;
        }
        resolve({
          status: 'error',
          reference,
          message: error instanceof Error ? error.message : 'Could not open Paystack checkout',
        });
      }
    });
  }
}
