declare module '@paystack/inline-js' {
  export interface PaystackPopupSuccess {
    id?: number;
    reference: string;
    message?: string;
  }

  export interface PaystackPopupError {
    message?: string;
  }

  export interface PaystackPopupCallbacks {
    onSuccess?: (transaction: PaystackPopupSuccess) => void;
    onCancel?: () => void;
    onError?: (error: PaystackPopupError) => void;
    onLoad?: (payload: { id?: number; accessCode?: string }) => void;
  }

  export default class PaystackPop {
    static CHANNELS: Record<string, string>;
    static isLoaded(): boolean;
    resumeTransaction(accessCode: string, callbacks?: PaystackPopupCallbacks): unknown;
    newTransaction(
      options: Record<string, unknown> & PaystackPopupCallbacks,
    ): unknown;
    cancelTransaction(idOrTransaction?: unknown): void;
  }
}
