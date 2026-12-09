import { hashPassword, verifyPassword } from './password.util';

describe('password.util', () => {
  it('hashes and verifies passwords', () => {
    const hash = hashPassword('ChangeMeNow!');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(verifyPassword('ChangeMeNow!', hash)).toBe(true);
    expect(verifyPassword('wrong-password', hash)).toBe(false);
  });
});
