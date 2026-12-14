import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1:';

function masterKey(): Buffer {
  const material =
    process.env.MFA_SECRET_KEY?.trim() ||
    process.env.SECRET_STORE_KEY?.trim() ||
    'plentywise-dev-only-key';
  return createHash('sha256').update(`mfa:${material}`).digest();
}

/** Envelope-encrypt a TOTP seed for DB storage (SEC-B05). */
export function encryptMfaSecret(plaintext: string): string {
  if (plaintext.startsWith(PREFIX)) {
    return plaintext;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${Buffer.concat([iv, tag, encrypted]).toString('base64url')}`;
}

/** Decrypt a stored MFA seed; plaintext legacy rows still work until re-enroll. */
export function decryptMfaSecret(stored: string | null | undefined): string | null {
  if (!stored) {
    return null;
  }
  if (!stored.startsWith(PREFIX)) {
    return stored;
  }
  const raw = Buffer.from(stored.slice(PREFIX.length), 'base64url');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const data = raw.subarray(28);
  const decipher = createDecipheriv('aes-256-gcm', masterKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
