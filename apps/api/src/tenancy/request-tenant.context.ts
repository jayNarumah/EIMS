import { AsyncLocalStorage } from 'node:async_hooks';
import type { ResolvedTenant } from '@plentywise/tenant-context';

export const requestTenantStorage = new AsyncLocalStorage<ResolvedTenant | null>();

export function getRequestTenant(): ResolvedTenant | null {
  return requestTenantStorage.getStore() ?? null;
}
