import { createHmac, timingSafeEqual } from 'node:crypto';
import { isDevRuntime } from '../common/secure-compare';

const DEFAULT_SIGNING_KEY = 'plentywise-dev-only-key';
/** Branding logos need long-lived URLs; refresh on branding read. */
export const MEDIA_URL_TTL_SECONDS = 60 * 60 * 24 * 365;

function signingKey(): string {
  const configured = (process.env.MEDIA_SIGNING_KEY ?? process.env.SECRET_STORE_KEY ?? '').trim();
  if (configured) {
    return configured;
  }
  if (isDevRuntime()) {
    return DEFAULT_SIGNING_KEY;
  }
  throw new Error('MEDIA_SIGNING_KEY or SECRET_STORE_KEY required to sign media URLs');
}

export function signMediaKey(key: string, expiresAtUnix: number): string {
  return createHmac('sha256', signingKey()).update(`${key}.${expiresAtUnix}`).digest('base64url');
}

export function buildSignedMediaUrl(publicBase: string, key: string, ttlSeconds = MEDIA_URL_TTL_SECONDS): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = signMediaKey(key, exp);
  const base = publicBase.replace(/\/$/, '');
  return `${base}/media/public/${key}?exp=${exp}&sig=${sig}`;
}

/** Extract storage key from a full or relative media/public URL (strips query). */
export function mediaKeyFromUrl(url: string): string | null {
  const match = url.match(/\/media\/public\/([^?\s]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

/** Re-sign a stored media URL so branding stays loadable after exp (SEC-B18). */
export function resignMediaUrlIfNeeded(url: string, publicBase: string): string {
  const key = mediaKeyFromUrl(url);
  if (!key) {
    return url;
  }
  let base = publicBase;
  try {
    if (/^https?:\/\//i.test(url)) {
      const parsed = new URL(url);
      const idx = parsed.pathname.indexOf('/media/public/');
      if (idx >= 0) {
        base = `${parsed.origin}${parsed.pathname.slice(0, idx)}`;
      }
    }
  } catch {
    // keep publicBase
  }
  try {
    return buildSignedMediaUrl(base, key);
  } catch {
    return url;
  }
}

export function verifyMediaSignature(
  key: string,
  expRaw: string | undefined,
  sigRaw: string | undefined,
): boolean {
  if (!expRaw || !sigRaw) {
    // Local DX: unsigned public media allowed only in development/test.
    return isDevRuntime();
  }
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  let expected: string;
  try {
    expected = signMediaKey(key, exp);
  } catch {
    return false;
  }
  const a = Buffer.from(sigRaw);
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}
