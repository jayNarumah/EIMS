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

/** Live SMS / WhatsApp / push adapters when creds exist (COM-02..04, INV-16). */
export async function deliverNonEmailChannel(
  message: ChannelMessage,
): Promise<ChannelDeliveryResult> {
  if (message.channel === 'sms') {
    return deliverSms(message);
  }
  if (message.channel === 'whatsapp') {
    return deliverWhatsApp(message);
  }
  if (message.channel === 'push') {
    return deliverPush(message);
  }
  return {
    status: 'failed',
    providerRef: 'channel-unsupported',
    error: `Unsupported communication channel: ${message.channel}`,
  };
}

async function deliverSms(message: ChannelMessage): Promise<ChannelDeliveryResult> {
  const provider = (process.env.SMS_PROVIDER ?? '').trim().toLowerCase();
  const apiKey = process.env.SMS_API_KEY?.trim();
  const from = process.env.SMS_FROM?.trim();
  if (!apiKey) {
    return {
      status: 'failed',
      providerRef: 'sms-adapter-unavailable',
      error: 'SMS delivery is not configured; use email',
    };
  }
  if (provider !== 'twilio' || !from) {
    return {
      status: 'failed',
      providerRef: 'sms-adapter-unverified',
      error: 'SMS API key is set but Twilio provider is not fully configured (SMS_PROVIDER=twilio, SMS_FROM)',
    };
  }
  const accountSid =
    process.env.SMS_ACCOUNT_SID?.trim() ??
    process.env.TWILIO_ACCOUNT_SID?.trim();
  if (!accountSid) {
    return {
      status: 'failed',
      providerRef: 'sms-twilio-incomplete',
      error: 'Twilio SMS requires SMS_ACCOUNT_SID (or TWILIO_ACCOUNT_SID)',
    };
  }
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
  const auth = Buffer.from(`${accountSid}:${apiKey}`).toString('base64');
  const body = new URLSearchParams({
    To: message.recipient,
    From: from,
    Body: message.subject ? `${message.subject}\n\n${message.bodyText}` : message.bodyText,
  });
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  const text = await response.text();
  if (!response.ok) {
    return {
      status: 'failed',
      providerRef: 'sms-twilio',
      error: `Twilio SMS failed (${response.status}): ${truncate(text, 240)}`,
    };
  }
  let sid = 'twilio-message';
  try {
    const json = JSON.parse(text) as { sid?: string };
    if (json.sid) {
      sid = json.sid;
    }
  } catch {
    // ignore
  }
  return { status: 'sent', providerRef: sid };
}

async function deliverWhatsApp(message: ChannelMessage): Promise<ChannelDeliveryResult> {
  const provider = (process.env.WHATSAPP_PROVIDER ?? '').trim().toLowerCase();
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token) {
    return {
      status: 'failed',
      providerRef: 'whatsapp-adapter-unavailable',
      error: 'WhatsApp delivery is not configured; use email',
    };
  }
  if (provider !== 'meta' || !phoneNumberId) {
    return {
      status: 'failed',
      providerRef: 'whatsapp-adapter-unverified',
      error:
        'WhatsApp token is set but Meta Cloud API is not fully configured (WHATSAPP_PROVIDER=meta, WHATSAPP_PHONE_NUMBER_ID)',
    };
  }
  const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: message.recipient.replace(/\D/g, ''),
      type: 'text',
      text: {
        preview_url: false,
        body: message.subject
          ? `${message.subject}\n\n${message.bodyText}`
          : message.bodyText,
      },
    }),
  });
  const text = await response.text();
  if (!response.ok) {
    return {
      status: 'failed',
      providerRef: 'whatsapp-meta',
      error: `Meta WhatsApp failed (${response.status}): ${truncate(text, 240)}`,
    };
  }
  let ref = 'meta-wa-message';
  try {
    const json = JSON.parse(text) as { messages?: Array<{ id?: string }> };
    const id = json.messages?.[0]?.id;
    if (id) {
      ref = id;
    }
  } catch {
    // ignore
  }
  return { status: 'sent', providerRef: ref };
}

async function deliverPush(message: ChannelMessage): Promise<ChannelDeliveryResult> {
  const provider = (process.env.PUSH_PROVIDER ?? '').trim().toLowerCase();
  const apiKey = process.env.PUSH_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: 'failed',
      providerRef: 'push-adapter-unavailable',
      error: 'Push delivery is not configured; use email',
    };
  }
  if (provider !== 'fcm') {
    return {
      status: 'failed',
      providerRef: 'push-adapter-unverified',
      error: 'Push API key is set but FCM is not configured (PUSH_PROVIDER=fcm)',
    };
  }

  const projectId = process.env.PUSH_FCM_PROJECT_ID?.trim();
  const endpoint = projectId
    ? `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`
    : 'https://fcm.googleapis.com/fcm/send';

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let payload: unknown;
  if (projectId) {
    headers.Authorization = `Bearer ${apiKey}`;
    payload = {
      message: {
        token: message.recipient,
        notification: {
          title: message.subject || message.fromName,
          body: message.bodyText,
        },
      },
    };
  } else {
    headers.Authorization = `key=${apiKey}`;
    payload = {
      to: message.recipient,
      notification: {
        title: message.subject || message.fromName,
        body: message.bodyText,
      },
    };
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  if (!response.ok) {
    return {
      status: 'failed',
      providerRef: 'push-fcm',
      error: `FCM push failed (${response.status}): ${truncate(text, 240)}`,
    };
  }
  let ref = 'fcm-message';
  try {
    const json = JSON.parse(text) as { name?: string; message_id?: string; multicast_id?: number };
    ref = json.name ?? json.message_id ?? String(json.multicast_id ?? ref);
  } catch {
    // ignore
  }
  return { status: 'sent', providerRef: ref };
}

function truncate(text: string, max: number): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  return compact.length > max ? `${compact.slice(0, max)}…` : compact;
}