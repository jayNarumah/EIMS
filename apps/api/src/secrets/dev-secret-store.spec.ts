import os from 'node:os';
import path from 'node:path';
import { DevSecretStore } from './dev-secret-store';

describe('DevSecretStore', () => {
  it('round-trips encrypted secrets', async () => {
    const dir = path.join(os.tmpdir(), `pw-secret-test-${Date.now()}`);
    const store = new DevSecretStore(dir, 'test-key');
    await store.put('tenant-db/demo/password', 's3cret-value');
    await expect(store.get('tenant-db/demo/password')).resolves.toBe('s3cret-value');
    await expect(store.get('missing')).resolves.toBeNull();
  });
});
