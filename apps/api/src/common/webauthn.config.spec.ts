import { resolveWebAuthnOrigin, webAuthnOrigins, webAuthnRpId } from './webauthn.config';

describe('webauthn config', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  it('defaults RP ID to localhost', () => {
    delete process.env.WEBAUTHN_RP_ID;
    expect(webAuthnRpId()).toBe('localhost');
  });

  it('parses origins from WEBAUTHN_ORIGINS', () => {
    process.env.WEBAUTHN_ORIGINS = 'http://localhost:4300, http://localhost:4301';
    expect(webAuthnOrigins()).toEqual(['http://localhost:4300', 'http://localhost:4301']);
  });

  it('prefers request origin when allow-listed', () => {
    process.env.WEBAUTHN_ORIGINS = 'http://localhost:4300,http://localhost:4301';
    expect(resolveWebAuthnOrigin('http://localhost:4301')).toBe('http://localhost:4301');
  });
});
