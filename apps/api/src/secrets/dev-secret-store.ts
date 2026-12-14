import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { isDevRuntime } from '../common/secure-compare';
import type { SecretStore } from './secret-store';

/**
 * Local vault adapter for Phase 0/1. Secrets are encrypted at rest under infra/secrets.
 * Replace with a real vault before production.
 */
export class DevSecretStore implements SecretStore {
  constructor(
    private readonly rootDir = process.env.SECRET_STORE_DIR ?? path.resolve(process.cwd(), '../../infra/secrets'),
    private readonly masterKey = DevSecretStore.resolveMasterKey(),
  ) {}

  private static resolveMasterKey(): string {
    const configured = process.env.SECRET_STORE_KEY;
    if (configured && configured !== 'plentywise-dev-only-key') {
      return configured;
    }
    if (isDevRuntime()) {
      return configured ?? 'plentywise-dev-only-key';
    }
    throw new Error(
      'SECRET_STORE_KEY must be set to a non-default value outside development/test',
    );
  }

  private key(): Buffer {
    return createHash('sha256').update(this.masterKey).digest();
  }

  private fileFor(ref: string): string {
    const safe = ref.replace(/[^a-zA-Z0-9/_-]/g, '_');
    return path.join(this.rootDir, `${safe}.bin`);
  }

  async put(ref: string, value: string): Promise<void> {
    await mkdir(path.dirname(this.fileFor(ref)), { recursive: true });
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    await writeFile(this.fileFor(ref), Buffer.concat([iv, tag, encrypted]));
  }

  async get(ref: string): Promise<string | null> {
    try {
      const raw = await readFile(this.fileFor(ref));
      const iv = raw.subarray(0, 12);
      const tag = raw.subarray(12, 28);
      const data = raw.subarray(28);
      const decipher = createDecipheriv('aes-256-gcm', this.key(), iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  }
}
