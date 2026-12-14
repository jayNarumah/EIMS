export type CommsChannel = 'email' | 'sms' | 'whatsapp' | 'push';

export type ChannelDeliveryResult =
  | { status: 'sent'; providerRef: string }
  | { status: 'queued'; providerRef: string }
  | { status: 'failed'; providerRef: string; error: string };

export interface ChannelMessage {
  channel: CommsChannel;
  fromName: string;
  recipient: string;
  subject: string;
  bodyText: string;
}

/** Honest adapters: non-email channels fail until env credentials exist (COM-02..04, INV-16). */
export function deliverNonEmailChannel(message: ChannelMessage): ChannelDeliveryResult {
  if (message.channel === 'sms') {
    const key = process.env.SMS_API_KEY?.trim();
    if (!key) {
      return {
        status: 'failed',
        providerRef: 'sms-adapter-unavailable',
        error: 'SMS delivery is not configured; use email',
      };
    }
    return {
      status: 'failed',
      providerRef: 'sms-adapter-unverified',
      error: 'SMS API key is set but no live SMS provider is wired; use email',
    };
  }
  if (message.channel === 'whatsapp') {
    const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    if (!token) {
      return {
        status: 'failed',
        providerRef: 'whatsapp-adapter-unavailable',
        error: 'WhatsApp delivery is not configured; use email',
      };
    }
    return {
      status: 'failed',
      providerRef: 'whatsapp-adapter-unverified',
      error: 'WhatsApp token is set but no live WhatsApp provider is wired; use email',
    };
  }
  if (message.channel === 'push') {
    const key = process.env.PUSH_API_KEY?.trim();
    if (!key) {
      return {
        status: 'failed',
        providerRef: 'push-adapter-unavailable',
        error: 'Push delivery is not configured; use email',
      };
    }
    return {
      status: 'failed',
      providerRef: 'push-adapter-unverified',
      error: 'Push API key is set but no live push provider is wired; use email',
    };
  }
  return {
    status: 'failed',
    providerRef: 'channel-unsupported',
    error: `Unsupported communication channel: ${message.channel}`,
  };
}
