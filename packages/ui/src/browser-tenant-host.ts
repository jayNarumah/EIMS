/** Apex hosts that are not a school tenant (manual host entry still allowed). */
const DEFAULT_PLATFORM_BROWSER_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  'landlord.plentywise.local',
  'landlord.localhost',
]);

/**
 * When the school/family SPA is opened on a tenant host
 * (`{slug}.localhost`, custom domain, etc.), return that hostname.
 * Bare platform hosts return null so the user can still type a host.
 */
export function browserTenantHost(
  hostname: string = typeof window !== 'undefined' ? window.location.hostname : '',
  platformHosts: Iterable<string> = DEFAULT_PLATFORM_BROWSER_HOSTS,
): string | null {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host) {
    return null;
  }
  const platform = platformHosts instanceof Set ? platformHosts : new Set(platformHosts);
  if (platform.has(host)) {
    return null;
  }
  return host;
}

/** Local school/family origin for a tenant hostname (dev DX). */
export function localPortalOrigin(
  tenantHost: string,
  port: 4301 | 4302,
  protocol: 'http:' | 'https:' = 'http:',
): string {
  const host = tenantHost.trim().toLowerCase();
  if (!host) {
    return `${protocol}//localhost:${port}`;
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1') {
    return `${protocol}//${host}:${port}`;
  }
  return `https://${host}`;
}

export function schoolPortalOrigin(tenantHost: string): string {
  const configured =
    typeof globalThis !== 'undefined'
      ? (globalThis as { PW_SCHOOL_ORIGIN?: string }).PW_SCHOOL_ORIGIN
      : undefined;
  if (configured?.trim()) {
    return configured.replace(/\/$/, '');
  }
  return localPortalOrigin(tenantHost, 4301);
}

export function familyPortalOrigin(tenantHost: string): string {
  const configured =
    typeof globalThis !== 'undefined'
      ? (globalThis as { PW_FAMILY_ORIGIN?: string }).PW_FAMILY_ORIGIN
      : undefined;
  if (configured?.trim()) {
    return configured.replace(/\/$/, '');
  }
  return localPortalOrigin(tenantHost, 4302);
}

/** Display helper for provision UI: `{slug}.{base}`. */
export function tenantBaseDomainLabel(): string {
  const configured =
    typeof globalThis !== 'undefined'
      ? (globalThis as { PW_TENANT_BASE_DOMAIN?: string }).PW_TENANT_BASE_DOMAIN
      : undefined;
  return (configured?.trim() || 'localhost').replace(/^\.+/, '').replace(/\.+$/, '');
}
