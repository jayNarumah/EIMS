import { deliverNonEmailChannel } from './channel-adapters';

describe('COM-02..04 channel adapters', () => {
  const previous: Record<string, string | undefined> = {};
  const envKeys = [
    'SMS_API_KEY',
    'SMS_PROVIDER',
    'SMS_FROM',
    'SMS_ACCOUNT_SID',
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_PROVIDER',
    'WHATSAPP_PHONE_NUMBER_ID',
    'PUSH_API_KEY',
    'PUSH_PROVIDER',
  ];

  beforeEach(() => {
    for (const key of envKeys) {
      previous[key] = process.env[key];
    }
    jest.restoreAllMocks();
  });

  afterEach(() => {
    for (const key of envKeys) {
      restore(key, previous[key]);
    }
  });

  it('fails SMS honestly when no adapter key is configured', async () => {
    delete process.env.SMS_API_KEY;
    const result = await deliverNonEmailChannel({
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

  it('fails WhatsApp when token exists but Meta provider is incomplete', async () => {
    process.env.WHATSAPP_ACCESS_TOKEN = 'test-token';
    delete process.env.WHATSAPP_PROVIDER;
    const result = await deliverNonEmailChannel({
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

  it('posts to Twilio when SMS_PROVIDER=twilio and creds are complete', async () => {
    process.env.SMS_PROVIDER = 'twilio';
    process.env.SMS_API_KEY = 'auth-token';
    process.env.SMS_ACCOUNT_SID = 'AC123';
    process.env.SMS_FROM = '+15550000000';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 201,
      text: async () => JSON.stringify({ sid: 'SM123' }),
    } as Response);
    const result = await deliverNonEmailChannel({
      channel: 'sms',
      fromName: 'School',
      recipient: '+2348000000000',
      subject: 'Notice',
      bodyText: 'Hello',
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(result).toEqual({ status: 'sent', providerRef: 'SM123' });
  });

  it('posts to Meta WhatsApp Cloud API when configured', async () => {
    process.env.WHATSAPP_PROVIDER = 'meta';
    process.env.WHATSAPP_ACCESS_TOKEN = 'graph-token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '12345';
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ messages: [{ id: 'wamid.abc' }] }),
    } as Response);
    const result = await deliverNonEmailChannel({
      channel: 'whatsapp',
      fromName: 'School',
      recipient: '+2348000000000',
      subject: 'Notice',
      bodyText: 'Hello',
    });
    expect(result).toEqual({ status: 'sent', providerRef: 'wamid.abc' });
  });

  it('uses legacy FCM when PUSH_PROVIDER=fcm and only server key is set', async () => {
    process.env.PUSH_PROVIDER = 'fcm';
    process.env.PUSH_API_KEY = 'fcm-server-key';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ message_id: 'msg-1' }),
    } as Response);
    const result = await deliverNonEmailChannel({
      channel: 'push',
      fromName: 'School',
      recipient: 'device-token',
      subject: 'Notice',
      bodyText: 'Hello',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://fcm.googleapis.com/fcm/send',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(result).toEqual({ status: 'sent', providerRef: 'msg-1' });
  });
});

function restore(key: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}