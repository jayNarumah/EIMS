import { isDevRuntime } from '../common/secure-compare';

/**
 * Local-only Paystack test defaults (ECMS branding mirror).
 * Outside development these MUST come from environment — never ship as production fallbacks (SEC-B01).
 */
export const ECMS_PAYSTACK_DEFAULTS = {
  publicKey: 'pk_test_0e8e87eb3fdf39c788648eefeb54063a3c293a3d',
  secretKey: 'sk_test_ea3b9e58d5945b9ad4498fdaa73fe2b61425a6d8',
  baseUrl: 'https://api.paystack.co',
} as const;

export interface PaystackCredentials {
  publicKey: string;
  secretKey: string;
  baseUrl: string;
  callbackUrl: string | null;
  source: 'env' | 'ecms-defaults';
}

export function resolvePaystackCredentials(): PaystackCredentials {
  const envSecret = (process.env.PAYSTACK_SECRET_KEY ?? '').trim();
  const envPublic = (process.env.PAYSTACK_PUBLIC_KEY ?? '').trim();
  const envBase = (process.env.PAYSTACK_BASE_URL ?? process.env.PAYSTACK_PAYMENT_URL ?? '').trim();
  const callbackUrl = (process.env.PAYSTACK_CALLBACK_URL ?? '').trim() || null;

  if (envSecret || envPublic) {
    return {
      publicKey: envPublic || ECMS_PAYSTACK_DEFAULTS.publicKey,
      secretKey: envSecret || ECMS_PAYSTACK_DEFAULTS.secretKey,
      baseUrl: (envBase || ECMS_PAYSTACK_DEFAULTS.baseUrl).replace(/\/$/, ''),
      callbackUrl,
      source: 'env',
    };
  }

  if (!isDevRuntime()) {
    throw new Error(
      'PAYSTACK_SECRET_KEY (and ideally PAYSTACK_PUBLIC_KEY) must be set outside development',
    );
  }

  return {
    publicKey: ECMS_PAYSTACK_DEFAULTS.publicKey,
    secretKey: ECMS_PAYSTACK_DEFAULTS.secretKey,
    baseUrl: ECMS_PAYSTACK_DEFAULTS.baseUrl,
    callbackUrl,
    source: 'ecms-defaults',
  };
}

export function isPaystackConfigured(): boolean {
  try {
    const creds = resolvePaystackCredentials();
    return Boolean(creds.secretKey && creds.secretKey.startsWith('sk_'));
  } catch {
    return false;
  }
}
