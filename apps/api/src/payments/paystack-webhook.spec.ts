import { createHmac } from 'node:crypto';
import { PaystackClient } from './paystack.client';

describe('PaystackClient webhook signature', () => {
  const previousSecret = process.env.PAYSTACK_SECRET_KEY;

  afterEach(() => {
    if (previousSecret === undefined) {
      delete process.env.PAYSTACK_SECRET_KEY;
    } else {
      process.env.PAYSTACK_SECRET_KEY = previousSecret;
    }
  });

  it('accepts a valid x-paystack-signature HMAC', () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_signature_fixture';
    const client = new PaystackClient();
    const rawBody = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: 'pw_fee_x' } }));
    const signature = createHmac('sha512', 'sk_test_signature_fixture').update(rawBody).digest('hex');
    expect(client.verifyWebhookSignature(rawBody, signature)).toBe(true);
  });

  it('rejects a tampered signature', () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_signature_fixture';
    const client = new PaystackClient();
    const rawBody = Buffer.from('{"event":"charge.success"}');
    expect(client.verifyWebhookSignature(rawBody, 'not-a-real-signature')).toBe(false);
  });

  it('normalizes allowed Paystack channels', () => {
    const client = new PaystackClient();
    expect(client.normalizeChannels(['card', 'BANK', 'unknown', 'ussd'])).toEqual([
      'card',
      'bank',
      'ussd',
    ]);
  });
});
