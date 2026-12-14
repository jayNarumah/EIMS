import { normalizeHostname } from '@plentywise/tenant-context';
import type { LandlordRegistryService } from '../control-plane/landlord-registry.service';

function staticCorsOrigins(env: NodeJS.ProcessEnv = process.env): Set<string> {
  return new Set(
    (env.CORS_ORIGINS ?? 'http://localhost:4300,http://localhost:4301,http://localhost:4302')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  );
}

function isLocalDevHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.plentywise.local')
  );
}

/**
 * Allow portal origins for:
 * - explicit CORS_ORIGINS
 * - local `{slug}.localhost` / `*.plentywise.local` school & family ports
 * - verified tenant hostnames (custom domains + managed subdomains)
 */
export function createCorsOriginDelegate(registry: LandlordRegistryService) {
  const staticOrigins = staticCorsOrigins();

  return async (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    if (!origin) {
      callback(null, true);
      return;
    }

    if (staticOrigins.has(origin)) {
      callback(null, true);
      return;
    }

    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      callback(null, false);
      return;
    }

    const hostname = normalizeHostname(url.hostname);
    if (!hostname) {
      callback(null, false);
      return;
    }

    if (isLocalDevHostname(hostname)) {
      callback(null, true);
      return;
    }

    try {
      await registry.resolveByHostname(hostname);
      callback(null, true);
    } catch {
      callback(null, false);
    }
  };
}
