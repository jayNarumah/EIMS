/**
 * Mirror of API security boot gates (SEC-B03/B07) so the worker refuses
 * insecure defaults outside development/test without cross-app imports.
 */
export function assertProductionSecurityConfig(): void {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (nodeEnv === 'development' || nodeEnv === 'test') {
    return;
  }

  const failures: string[] = [];
  const DEFAULT_WORKER_SECRET = 'plentywise-dev-worker-secret';
  const DEFAULT_SECRET_STORE_KEY = 'plentywise-dev-only-key';

  if ((process.env.ALLOW_DEV_DEFAULTS ?? '').toLowerCase() === 'true') {
    failures.push('ALLOW_DEV_DEFAULTS must not be true outside development');
  }
  if ((process.env.ALLOW_DEV_SECRET_STORE ?? '').toLowerCase() === 'true') {
    failures.push('ALLOW_DEV_SECRET_STORE must not be true outside development');
  }

  const storeKey = (process.env.SECRET_STORE_KEY ?? '').trim();
  if (!storeKey || storeKey === DEFAULT_SECRET_STORE_KEY) {
    failures.push('SECRET_STORE_KEY must be a non-default value outside development');
  }

  const workerSecret = (process.env.WORKER_SHARED_SECRET ?? '').trim();
  if (!workerSecret || workerSecret === DEFAULT_WORKER_SECRET) {
    failures.push('WORKER_SHARED_SECRET must be a non-default value outside development');
  }

  if (!(process.env.REDIS_HOST ?? '').trim()) {
    failures.push('REDIS_HOST is required outside development');
  }

  const migratorUser = (process.env.TENANT_MIGRATOR_USER ?? '').trim();
  const migratorPassword = (process.env.TENANT_MIGRATOR_PASSWORD ?? '').trim();
  if (!migratorUser || !migratorPassword) {
    failures.push('TENANT_MIGRATOR_USER and TENANT_MIGRATOR_PASSWORD are required outside development');
  }

  const vaultBackend = (process.env.SECRET_VAULT_BACKEND ?? 'file').trim().toLowerCase();
  if (vaultBackend === 'file') {
    failures.push('SECRET_VAULT_BACKEND=file is not allowed outside development');
  }
  if (vaultBackend === 'kms') {
    const region = (process.env.AWS_REGION ?? process.env.SECRET_KMS_REGION ?? '').trim();
    if (!region) {
      failures.push('AWS_REGION or SECRET_KMS_REGION is required when SECRET_VAULT_BACKEND=kms');
    }
  }

  if (failures.length) {
    throw new Error(`Worker security boot refused:\n- ${failures.join('\n- ')}`);
  }
}
