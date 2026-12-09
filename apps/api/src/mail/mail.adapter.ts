import { Injectable, Logger } from '@nestjs/common';
import { createConnection } from 'node:net';

export interface OutboundMail {
  from: string;
  to: string;
  subject: string;
  bodyText: string;
}

export type MailDeliveryResult =
  | { status: 'sent'; providerRef: string }
  | { status: 'queued'; providerRef: string }
  | { status: 'failed'; providerRef: string; error: string };

/**
 * Minimal SMTP client for local Mailhog/Mailpit and configured relays.
 * No fake success: without SMTP_HOST the message stays queued.
 */
@Injectable()
export class MailAdapter {
  private readonly logger = new Logger(MailAdapter.name);

  async send(message: OutboundMail): Promise<MailDeliveryResult> {
    const host = process.env.SMTP_HOST?.trim();
    const port = Number(process.env.SMTP_PORT ?? '1026');
    if (!host) {
      return { status: 'queued', providerRef: 'smtp-not-configured' };
    }
    try {
      await this.smtpSend(host, port, message);
      return { status: 'sent', providerRef: `smtp://${host}:${port}` };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      this.logger.warn(`SMTP delivery failed: ${text}`);
      return { status: 'failed', providerRef: `smtp://${host}:${port}`, error: text };
    }
  }

  private smtpSend(host: string, port: number, message: OutboundMail): Promise<void> {
    const from = message.from.replace(/[\r\n]/g, '');
    const to = message.to.replace(/[\r\n]/g, '');
    const subject = message.subject.replace(/[\r\n]/g, '');
    const body = message.bodyText.replace(/\r?\n/g, '\r\n');
    const payload = [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      '',
      body,
      '',
    ].join('\r\n');

    return new Promise((resolve, reject) => {
      const socket = createConnection({ host, port }, () => {
        let step = 0;
        const commands = [
          `EHLO plentywise.local\r\n`,
          `MAIL FROM:<${from}>\r\n`,
          `RCPT TO:<${to}>\r\n`,
          `DATA\r\n`,
          `${payload}\r\n.\r\n`,
          `QUIT\r\n`,
        ];
        let buffer = '';
        const writeNext = () => {
          if (step >= commands.length) {
            return;
          }
          socket.write(commands[step]);
          step += 1;
        };
        socket.on('data', (chunk) => {
          buffer += chunk.toString('utf8');
          while (buffer.includes('\n')) {
            const idx = buffer.indexOf('\n');
            const line = buffer.slice(0, idx).trim();
            buffer = buffer.slice(idx + 1);
            if (/^[45]\d\d/.test(line)) {
              socket.destroy();
              reject(new Error(line));
              return;
            }
            if (/^220 /.test(line) || /^250 /.test(line) || /^354 /.test(line) || /^221 /.test(line)) {
              if (step >= commands.length) {
                socket.end();
                resolve();
                return;
              }
              writeNext();
            }
          }
        });
        socket.on('error', reject);
        socket.on('close', () => {
          if (step < commands.length) {
            reject(new Error('SMTP connection closed early'));
          }
        });
      });
      socket.setTimeout(10_000, () => {
        socket.destroy();
        reject(new Error('SMTP timeout'));
      });
      socket.on('error', reject);
    });
  }
}
