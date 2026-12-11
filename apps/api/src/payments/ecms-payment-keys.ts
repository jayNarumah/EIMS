/**
 * Default Paystack credentials mirrored from ECMS tenant branding
 * (ECMS-V2 `internal/models/tenant/branding.go` PublicDefaults / PrivateDefaults).
 * Env overrides win; never fabricate a successful charge without a real provider response.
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
  const secretKey = (process.env.PAYSTACK_SECRET_KEY ?? '').trim() || ECMS_PAYSTACK_DEFAULTS.secretKey;
  const publicKey = (process.env.PAYSTACK_PUBLIC_KEY ?? '').trim() || ECMS_PAYSTACK_DEFAULTS.publicKey;
  const baseUrl =
    (process.env.PAYSTACK_BASE_URL ?? process.env.PAYSTACK_PAYMENT_URL ?? '').trim() ||
    ECMS_PAYSTACK_DEFAULTS.baseUrl;
  const callbackUrl = (process.env.PAYSTACK_CALLBACK_URL ?? '').trim() || null;
  const fromEnv = Boolean(
    (process.env.PAYSTACK_SECRET_KEY ?? '').trim() || (process.env.PAYSTACK_PUBLIC_KEY ?? '').trim(),
  );
  return {
    publicKey,
    secretKey,
    baseUrl: baseUrl.replace(/\/$/, ''),
    callbackUrl,
    source: fromEnv ? 'env' : 'ecms-defaults',
  };
}

export function isPaystackConfigured(): boolean {
  const creds = resolvePaystackCredentials();
  return Boolean(creds.secretKey && creds.secretKey.startsWith('sk_'));
}
