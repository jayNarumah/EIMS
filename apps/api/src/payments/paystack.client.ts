import { Injectable, Logger } from '@nestjs/common';
import { resolvePaystackCredentials } from './ecms-payment-keys';

export interface PaystackInitResult {
  reference: string;
  authorizationUrl: string;
  accessCode: string;
  raw: Record<string, unknown>;
}

export interface PaystackVerifyResult {
  status: 'success' | 'failed' | 'abandoned' | 'pending';
  amountMinor: number;
  currency: string;
  reference: string;
  paidAt: string | null;
  raw: Record<string, unknown>;
}

export interface PaystackTransferResult {
  status: 'success' | 'pending' | 'failed';
  reference: string;
  transferCode: string | null;
  raw: Record<string, unknown>;
  error?: string;
}

@Injectable()
export class PaystackClient {
  private readonly logger = new Logger(PaystackClient.name);

  getPublicConfig() {
    const creds = resolvePaystackCredentials();
    return {
      publicKey: creds.publicKey,
      baseUrl: creds.baseUrl,
      source: creds.source,
      configured: Boolean(creds.secretKey?.startsWith('sk_')),
    };
  }

  async initializeTransaction(input: {
    email: string;
    amountMinor: number;
    reference: string;
    callbackUrl?: string;
    metadata?: Record<string, unknown>;
  }): Promise<PaystackInitResult> {
    const creds = resolvePaystackCredentials();
    const body: Record<string, unknown> = {
      email: input.email,
      amount: input.amountMinor,
      reference: input.reference,
      currency: 'NGN',
      metadata: input.metadata ?? {},
    };
    const callback = input.callbackUrl ?? creds.callbackUrl;
    if (callback) {
      body.callback_url = callback;
    }
    const data = await this.request<Record<string, unknown>>('POST', '/transaction/initialize', body);
    return {
      reference: String(data.reference ?? input.reference),
      authorizationUrl: String(data.authorization_url ?? ''),
      accessCode: String(data.access_code ?? ''),
      raw: data,
    };
  }

  async verifyTransaction(reference: string): Promise<PaystackVerifyResult> {
    const data = await this.request<Record<string, unknown>>(
      'GET',
      `/transaction/verify/${encodeURIComponent(reference)}`,
    );
    const statusRaw = String(data.status ?? 'failed').toLowerCase();
    let status: PaystackVerifyResult['status'] = 'failed';
    if (statusRaw === 'success') {
      status = 'success';
    } else if (statusRaw === 'abandoned') {
      status = 'abandoned';
    } else if (statusRaw === 'ongoing' || statusRaw === 'pending' || statusRaw === 'processing') {
      status = 'pending';
    }
    return {
      status,
      amountMinor: Number(data.amount ?? 0),
      currency: String(data.currency ?? 'NGN'),
      reference: String(data.reference ?? reference),
      paidAt: data.paid_at ? String(data.paid_at) : null,
      raw: data,
    };
  }

  async createTransferRecipient(input: {
    name: string;
    accountNumber: string;
    bankCode: string;
  }): Promise<{ recipientCode: string; raw: Record<string, unknown> }> {
    const data = await this.request<Record<string, unknown>>('POST', '/transferrecipient', {
      type: 'nuban',
      name: input.name,
      account_number: input.accountNumber,
      bank_code: input.bankCode,
      currency: 'NGN',
    });
    return {
      recipientCode: String(data.recipient_code ?? ''),
      raw: data,
    };
  }

  async initiateTransfer(input: {
    amountMinor: number;
    recipientCode: string;
    reference: string;
    reason?: string;
  }): Promise<PaystackTransferResult> {
    try {
      const data = await this.request<Record<string, unknown>>('POST', '/transfer', {
        source: 'balance',
        amount: input.amountMinor,
        recipient: input.recipientCode,
        reference: input.reference,
        reason: input.reason ?? 'Payroll payout',
      });
      const statusRaw = String(data.status ?? 'pending').toLowerCase();
      return {
        status: statusRaw === 'success' ? 'success' : statusRaw === 'failed' ? 'failed' : 'pending',
        reference: String(data.reference ?? input.reference),
        transferCode: data.transfer_code ? String(data.transfer_code) : null,
        raw: data,
      };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Paystack transfer failed: ${text}`);
      return {
        status: 'failed',
        reference: input.reference,
        transferCode: null,
        raw: {},
        error: text,
      };
    }
  }

  private async request<T>(method: string, path: string, body?: Record<string, unknown>): Promise<T> {
    const creds = resolvePaystackCredentials();
    if (!creds.secretKey.startsWith('sk_')) {
      throw new Error('Paystack secret key is not configured');
    }
    const response = await fetch(`${creds.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${creds.secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await response.json()) as {
      status: boolean;
      message?: string;
      data?: T;
    };
    if (!response.ok || !json.status || json.data == null) {
      throw new Error(json.message ?? `Paystack ${method} ${path} failed`);
    }
    return json.data;
  }
}
