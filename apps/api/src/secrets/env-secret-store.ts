import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { SecretStore } from './secret-store';

/**
 * Env/file vault: JSON map at SECRET_STORE_ENV_FILE and/or SECRET_REF__* env vars.
 */
export class EnvSecretStore implements SecretStore {
  private readonly envFile = process.env.SECRET_STORE_ENV_FILE?.trim();

  private envKeyForRef(ref: string): string {
    const slug = ref
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toUpperCase();
    return `SECRET_REF__${slug}`;
  }

  private async readFileMap(): Promise<Record<string, string>> {
    if (!this.envFile) {
      return {};
    }
    try {
      const raw = await readFile(this.envFile, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, string> = {};
        for (const [key, value] of Object.entries(parsed)) {
          if (typeof value === 'string') {
            out[key] = value;
          }
        }
        return out;
      }
    } catch {
      return {};
    }
    return {};
  }

  private async writeFileMap(data: Record<string, string>): Promise<void> {
    if (!this.envFile) {
      return;
    }
    await mkdir(path.dirname(this.envFile), { recursive: true });
    await writeFile(this.envFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  }

  async get(ref: string): Promise<string | null> {
    const envKey = this.envKeyForRef(ref);
    const fromEnv = process.env[envKey]?.trim();
    if (fromEnv) {
      return fromEnv;
    }
    const map = await this.readFileMap();
    return map[ref] ?? null;
  }

  async put(ref: string, value: string): Promise<void> {
    const map = await this.readFileMap();
    map[ref] = value;
    await this.writeFileMap(map);
    process.env[this.envKeyForRef(ref)] = value;
  }
}