import { deliverNonEmailChannel } from './channel-adapters';

describe('COM-02..04 channel adapters', () => {
  const previous = {
    sms: process.env.SMS_API_KEY,
    wa: process.env.WHATSAPP_ACCESS_TOKEN,
    push: process.env.PUSH_API_KEY,
  };

  afterEach(() => {
    restore('SMS_API_KEY', previous.sms);
    restore('WHATSAPP_ACCESS_TOKEN', previous.wa);
    restore('PUSH_API_KEY', previous.push);
  });

  it('fails SMS honestly when no adapter key is configured', () => {
    delete process.env.SMS_API_KEY;
    const result = deliverNonEmailChannel({
      channel: 'sms',
      fromName: 'School',
      recipient: '+2348000000000',
      subject: 'Notice',
      bodyText: 'Hello',
    });
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toMatch(/not configured/i);
    }
  });

  it('still refuses fake WhatsApp success when a token is present but unwired', () => {
    process.env.WHATSAPP_ACCESS_TOKEN = 'test-token';
    const result = deliverNonEmailChannel({
      channel: 'whatsapp',
      fromName: 'School',
      recipient: '+2348000000000',
      subject: 'Notice',
      bodyText: 'Hello',
    });
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.providerRef).toBe('whatsapp-adapter-unverified');
    }
  });
});

function restore(key: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}
