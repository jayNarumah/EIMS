import { ECMS_PAYSTACK_DEFAULTS, resolvePaystackCredentials } from './ecms-payment-keys';

describe('ECMS Paystack credentials', () => {
  const previous = {
    secret: process.env.PAYSTACK_SECRET_KEY,
    public: process.env.PAYSTACK_PUBLIC_KEY,
    base: process.env.PAYSTACK_BASE_URL,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries({
      PAYSTACK_SECRET_KEY: previous.secret,
      PAYSTACK_PUBLIC_KEY: previous.public,
      PAYSTACK_BASE_URL: previous.base,
    })) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('falls back to ECMS branding defaults when env is empty', () => {
    delete process.env.PAYSTACK_SECRET_KEY;
    delete process.env.PAYSTACK_PUBLIC_KEY;
    delete process.env.PAYSTACK_BASE_URL;
    const creds = resolvePaystackCredentials();
    expect(creds.secretKey).toBe(ECMS_PAYSTACK_DEFAULTS.secretKey);
    expect(creds.publicKey).toBe(ECMS_PAYSTACK_DEFAULTS.publicKey);
    expect(creds.source).toBe('ecms-defaults');
  });
});
