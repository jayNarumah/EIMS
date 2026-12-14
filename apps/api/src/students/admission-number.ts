/** Configurable student admission-number generation (INV-05). */

export type AdmissionSequenceScope =
  | 'tenant'
  | 'branch'
  | 'year'
  | 'branch_year'
  | 'session'
  | 'branch_session';

export interface AdmissionNumberPolicy {
  auto: boolean;
  allowManual: boolean;
  pattern: string;
  prefix: string;
  sequenceScope: AdmissionSequenceScope;
}

export interface AdmissionNumberContext {
  now?: Date;
  prefix: string;
  branchCode: string;
  branchName: string;
  branchId: string;
  sessionCode: string;
  sequence: number;
}

export const DEFAULT_ADMISSION_NUMBER_POLICY: AdmissionNumberPolicy = {
  auto: true,
  allowManual: true,
  pattern: '{PREFIX}/{YYYY}/{SEQ:4}',
  prefix: 'STU',
  sequenceScope: 'year',
};

const SCOPE_VALUES = new Set<AdmissionSequenceScope>([
  'tenant',
  'branch',
  'year',
  'branch_year',
  'session',
  'branch_session',
]);

export function parseAdmissionSequenceScope(value: unknown): AdmissionSequenceScope {
  if (typeof value === 'string' && SCOPE_VALUES.has(value as AdmissionSequenceScope)) {
    return value as AdmissionSequenceScope;
  }
  return DEFAULT_ADMISSION_NUMBER_POLICY.sequenceScope;
}

export function parseAdmissionPattern(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  return DEFAULT_ADMISSION_NUMBER_POLICY.pattern;
}

export function parseAdmissionPrefix(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim().slice(0, 32);
  }
  return DEFAULT_ADMISSION_NUMBER_POLICY.prefix;
}

export function sanitizeTokenPart(value: string, fallback = 'X'): string {
  const cleaned = value
    .normalize('NFKD')
    .replace(/[^\w]+/g, '')
    .toUpperCase();
  return cleaned.slice(0, 24) || fallback;
}

export function buildSequenceScopeKey(
  scope: AdmissionSequenceScope,
  ctx: {
    branchId: string;
    year: number;
    sessionCode: string;
  },
): string {
  const branch = ctx.branchId || 'none';
  const session = sanitizeTokenPart(ctx.sessionCode || 'none', 'NONE');
  switch (scope) {
    case 'tenant':
      return 'tenant';
    case 'branch':
      return `branch:${branch}`;
    case 'year':
      return `year:${ctx.year}`;
    case 'branch_year':
      return `branch:${branch}:year:${ctx.year}`;
    case 'session':
      return `session:${session}`;
    case 'branch_session':
      return `branch:${branch}:session:${session}`;
    default:
      return `year:${ctx.year}`;
  }
}

function randomToken(length: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

/**
 * Expand a school-defined pattern.
 * Tokens: {PREFIX} {YYYY} {YY} {MM} {DD} {YYYYMM}
 * {BRANCH} {BRANCH_NAME} {BRANCH_ID8} {SESSION}
 * {SEQ} {SEQ:n} {RAND:n}
 * Unknown tokens are left blank. If the pattern has neither SEQ nor RAND,
 * `/{SEQ:4}` is appended so numbers stay unique.
 */
export function expandAdmissionNumberPattern(
  pattern: string,
  ctx: AdmissionNumberContext,
): string {
  const now = ctx.now ?? new Date();
  const yyyy = String(now.getUTCFullYear());
  const yy = yyyy.slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');

  const values: Record<string, string> = {
    PREFIX: sanitizeTokenPart(ctx.prefix, 'STU'),
    YYYY: yyyy,
    YY: yy,
    MM: mm,
    DD: dd,
    YYYYMM: `${yyyy}${mm}`,
    BRANCH: sanitizeTokenPart(ctx.branchCode, 'BR'),
    BRANCH_NAME: sanitizeTokenPart(ctx.branchName, 'BR'),
    BRANCH_ID8: (ctx.branchId || '00000000').replace(/-/g, '').slice(0, 8).toUpperCase(),
    SESSION: sanitizeTokenPart(ctx.sessionCode, 'SESS'),
  };

  let ensured = pattern.trim() || DEFAULT_ADMISSION_NUMBER_POLICY.pattern;
  if (!/\{SEQ(?::\d+)?\}/i.test(ensured) && !/\{RAND:\d+\}/i.test(ensured)) {
    ensured = `${ensured}/{SEQ:4}`;
  }

  const expanded = ensured.replace(/\{([A-Z0-9_]+)(?::(\d+))?\}/gi, (_full, rawName: string, rawWidth?: string) => {
    const name = rawName.toUpperCase();
    if (name === 'SEQ') {
      const width = Math.min(Math.max(Number(rawWidth ?? 4) || 4, 1), 12);
      return String(ctx.sequence).padStart(width, '0');
    }
    if (name === 'RAND') {
      const width = Math.min(Math.max(Number(rawWidth ?? 4) || 4, 2), 12);
      return randomToken(width);
    }
    return values[name] ?? '';
  });

  return expanded.replace(/\/{2,}/g, '/').replace(/^\/|\/$/g, '').slice(0, 64);
}

export function assertAdmissionNumberFormat(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 64) {
    throw new Error('Admission number must be between 2 and 64 characters');
  }
  return trimmed;
}
