import { DevSecretStore } from './dev-secret-store';
import { EnvSecretStore } from './env-secret-store';
import { KmsSecretStore } from './kms-secret-store';
import type { SecretStore } from './secret-store';

/**
 * Select vault backend from SECRET_VAULT_BACKEND:
 * - file (default, local AES files)
 * - env (SECRET_REF__* / SECRET_STORE_ENV_FILE)
 * - kms (AWS Secrets Manager / compatible endpoint)
 */
export function createSecretStore(): SecretStore {
  const backend = (process.env.SECRET_VAULT_BACKEND ?? 'file').trim().toLowerCase();
  if (backend === 'env') {
    return new EnvSecretStore();
  }
  if (backend === 'kms' || backend === 'aws' || backend === 'secretsmanager') {
    return new KmsSecretStore();
  }
  return new DevSecretStore();
}
