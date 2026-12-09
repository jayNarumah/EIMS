import { MailAdapter } from './mail.adapter';

describe('MailAdapter', () => {
  const previous = process.env.SMTP_HOST;

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.SMTP_HOST;
    } else {
      process.env.SMTP_HOST = previous;
    }
  });

  it('queues when SMTP is not configured (no fake sent)', async () => {
    delete process.env.SMTP_HOST;
    const adapter = new MailAdapter();
    const result = await adapter.send({
      from: 'school@example.com',
      to: 'parent@example.com',
      subject: 'Hello',
      bodyText: 'Body',
    });
    expect(result.status).toBe('queued');
    expect(result.providerRef).toBe('smtp-not-configured');
  });
});
