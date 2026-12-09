/**
 * Trusted tenant resolution contracts (INV-01 / INV-02).
 * Client-supplied tenant IDs must never override verified host / integration credentials.
 */

export type TenantResolutionSource = 'verified_domain' | 'integration_credential' | 'platform';

export interface ResolvedTenant {
  tenantId: string;
  slug: string;
  status: string;
  primaryHostname: string | null;
  dbName: string | null;
  storagePrefix: string;
  cachePrefix: string;
  source: TenantResolutionSource;
}

export class TenantResolutionError extends Error {
  constructor(
    message: string,
    readonly code: 'UNKNOWN_HOST' | 'MISMATCH' | 'INACTIVE' | 'MISSING_CONTEXT',
  ) {
    super(message);
    this.name = 'TenantResolutionError';
  }
}

export function normalizeHostname(hostHeader: string | undefined | null): string {
  if (!hostHeader) {
    throw new TenantResolutionError('Host header missing', 'UNKNOWN_HOST');
  }
  const withoutPort = hostHeader.split(':')[0]?.trim().toLowerCase() ?? '';
  if (!withoutPort || withoutPort === 'localhost' || withoutPort === '127.0.0.1') {
    return withoutPort || 'localhost';
  }
  return withoutPort;
}

export function assertActiveTenant(tenant: ResolvedTenant): ResolvedTenant {
  if (tenant.status !== 'active' && tenant.status !== 'provisioning' && tenant.status !== 'validating') {
    throw new TenantResolutionError(`Tenant ${tenant.slug} is not active`, 'INACTIVE');
  }
  return tenant;
}

export function storageKey(tenant: ResolvedTenant, ...parts: string[]): string {
  return [tenant.storagePrefix, ...parts].join('/');
}

export function cacheKey(tenant: ResolvedTenant, ...parts: string[]): string {
  return [tenant.cachePrefix, ...parts].join(':');
}
