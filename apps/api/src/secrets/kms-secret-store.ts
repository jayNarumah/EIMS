import {
  CreateSecretCommand,
  GetSecretValueCommand,
  PutSecretValueCommand,
  ResourceExistsException,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';
import type { SecretStore } from './secret-store';

/**
 * SEC-VAULT: AWS Secrets Manager (or compatible) backend.
 * Requires SECRET_VAULT_BACKEND=kms and AWS credentials / endpoint.
 * Secret names are prefixed with SECRET_KMS_PREFIX (default plentywise/).
 */
export class KmsSecretStore implements SecretStore {
  private readonly client: SecretsManagerClient;
  private readonly prefix: string;

  constructor() {
    const region = (process.env.AWS_REGION ?? process.env.SECRET_KMS_REGION ?? 'us-east-1').trim();
    const endpoint = (process.env.SECRET_KMS_ENDPOINT ?? '').trim() || undefined;
    this.prefix = (process.env.SECRET_KMS_PREFIX ?? 'plentywise/').trim();
    this.client = new SecretsManagerClient({
      region,
      endpoint,
    });
  }

  private nameFor(ref: string): string {
    const safe = ref.replace(/[^a-zA-Z0-9/_-]+/g, '_').replace(/^\/+/, '');
    return `${this.prefix}${safe}`;
  }

  async get(ref: string): Promise<string | null> {
    try {
      const result = await this.client.send(
        new GetSecretValueCommand({ SecretId: this.nameFor(ref) }),
      );
      if (typeof result.SecretString === 'string') {
        return result.SecretString;
      }
      if (result.SecretBinary) {
        return Buffer.from(result.SecretBinary).toString('utf8');
      }
      return null;
    } catch (error) {
      const name = (error as { name?: string })?.name;
      if (name === 'ResourceNotFoundException' || name === 'ResourceNotFound') {
        return null;
      }
      throw error;
    }
  }

  async put(ref: string, value: string): Promise<void> {
    const secretId = this.nameFor(ref);
    try {
      await this.client.send(
        new CreateSecretCommand({
          Name: secretId,
          SecretString: value,
        }),
      );
    } catch (error) {
      if (error instanceof ResourceExistsException || (error as { name?: string })?.name === 'ResourceExistsException') {
        await this.client.send(
          new PutSecretValueCommand({
            SecretId: secretId,
            SecretString: value,
          }),
        );
        return;
      }
      throw error;
    }
  }
}
