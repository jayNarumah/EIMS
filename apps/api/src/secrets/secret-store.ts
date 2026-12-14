/** SEC-VAULT: shared contract for tenant secret references. */
export interface SecretStore {
  put(ref: string, value: string): Promise<void>;
  get(ref: string): Promise<string | null>;
}

export const SECRET_STORE = 'SECRET_STORE';