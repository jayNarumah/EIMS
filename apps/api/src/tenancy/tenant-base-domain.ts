const RESERVED_SUBDOMAINS = new Set([
  'www',
  'api',
  'app',
  'landlord',
  'admin',
  'mail',
  'smtp',
  'ftp',
  'status',
  'docs',
  'support',
  'billing',
  'cdn',
  'static',
  'assets',
  'government',
  'gov',
  'ngo',
  'family',
  'school',
  'platform',
]);

/** Apex domain under which every tenant receives `{slug}.{base}` (INV-02). */
export function tenantBaseDomain(env: NodeJS.ProcessEnv = process.env): string {
  // Local default: `{slug}.localhost` → open school at http://{slug}.localhost:4301
  const raw = (env.TENANT_BASE_DOMAIN ?? 'localhost').trim().toLowerCase();
  return raw.replace(/^\.+/, '').replace(/\.+$/, '');
}

export function tenantSubdomainHostname(
  slug: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return `${slug.trim().toLowerCase()}.${tenantBaseDomain(env)}`;
}

export function isReservedTenantSlug(slug: string): boolean {
  return RESERVED_SUBDOMAINS.has(slug.trim().toLowerCase());
}

export function isPlatformManagedSubdomain(
  hostname: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const host = hostname.trim().toLowerCase();
  const base = tenantBaseDomain(env);
  return host === base || host.endsWith(`.${base}`);
}

export function slugFromManagedSubdomain(
  hostname: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const host = hostname.trim().toLowerCase();
  const base = tenantBaseDomain(env);
  if (!host.endsWith(`.${base}`)) {
    return null;
  }
  const prefix = host.slice(0, -(base.length + 1));
  if (!prefix || prefix.includes('.')) {
    return null;
  }
  return prefix;
}
