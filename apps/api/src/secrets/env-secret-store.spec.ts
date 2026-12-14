import os from 'node:os';
import path from 'node:path';
import { EnvSecretStore } from './env-secret-store';

describe('EnvSecretStore', () => {
  it('round-trips secrets via SECRET_STORE_ENV_FILE', async () => {
    const file = path.join(os.tmpdir(), `pw-env-secrets-${Date.now()}.json`);
    const previous = process.env.SECRET_STORE_ENV_FILE;
    process.env.SECRET_STORE_ENV_FILE = file;
    const store = new EnvSecretStore();
    await store.put('tenant/demo/db', 'pw');
    await expect(store.get('tenant/demo/db')).resolves.toBe('pw');
  });
});