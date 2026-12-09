import { generateTotp, generateTotpSecret, verifyTotp } from './totp.util';

describe('totp util', () => {
  it('generates and verifies codes in the current window', () => {
    const secret = generateTotpSecret();
    const code = generateTotp(secret);
    expect(verifyTotp(secret, code)).toBe(true);
    expect(verifyTotp(secret, '000000')).toBe(false);
  });
});
