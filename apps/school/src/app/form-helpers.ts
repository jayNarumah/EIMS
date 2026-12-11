/** Slug for system codes — never shown as a free-text form field. */
export function slugifyCode(value: string, fallback = 'item'): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || fallback;
}

/** Short unique suffix for numbers that must stay unique (invoices, journals). */
export function autoRef(prefix: string): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:TZ.]/g, '')
    .slice(0, 14);
  return `${prefix}-${stamp}`;
}

export function stableDeviceId(storageKey = 'pw.offline.deviceId'): string {
  if (typeof localStorage === 'undefined') {
    return `device-${Date.now()}`;
  }
  const existing = localStorage.getItem(storageKey);
  if (existing) {
    return existing;
  }
  const created = `device-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
  localStorage.setItem(storageKey, created);
  return created;
}

export const LEDGER_ACCOUNTS = [
  { code: '1000', label: 'Cash' },
  { code: '1100', label: 'Bank' },
  { code: '1200', label: 'Accounts receivable' },
  { code: '2000', label: 'Accounts payable' },
  { code: '3000', label: 'Equity' },
  { code: '4000', label: 'Fee revenue' },
  { code: '5000', label: 'Operating expense' },
  { code: '5100', label: 'Payroll expense' },
] as const;

export const PROGRAMME_OPTIONS = [
  { code: '', label: 'Conventional (default)' },
  { code: 'islamiyyah', label: 'Islamiyyah' },
] as const;
