import { timingSafeEqual } from 'node:crypto';

/** Constant-time string compare for shared secrets (length mismatch → false). */
export function secureEquals(provided: string | undefined, expected: string): boolean {
  if (!provided || !expected) {
    return false;
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export function isDevRuntime(): boolean {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  return (
    nodeEnv === 'development' ||
    nodeEnv === 'test' ||
    process.env.ALLOW_DEV_DEFAULTS === 'true' ||
    process.env.ALLOW_DEV_SECRET_STORE === 'true'
  );
}
