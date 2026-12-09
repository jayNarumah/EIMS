import type { GrantTuple } from '@plentywise/authz';

export interface PlatformActor {
  id: string;
  email: string;
  displayName: string;
  sessionId: string;
  grants: GrantTuple[];
}

export const PLATFORM_ACTOR_KEY = 'plentywisePlatformActor';
