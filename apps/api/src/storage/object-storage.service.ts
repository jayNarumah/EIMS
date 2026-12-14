import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PutObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';

/**
 * S3-compatible object storage (MinIO) with local disk fallback so branding
 * uploads work end-to-end without optional registry-backed MinIO.
 */
@Injectable()
export class ObjectStorageService {
  private readonly logger = new Logger(ObjectStorageService.name);
  private readonly client: S3Client | null;
  private readonly bucket: string | null;
  private readonly localRoot: string;

  constructor() {
    const endpoint = (process.env.S3_ENDPOINT ?? process.env.MINIO_ENDPOINT ?? '').trim();
    const accessKeyId = (process.env.S3_ACCESS_KEY ?? process.env.MINIO_ROOT_USER ?? '').trim();
    const secretAccessKey = (
      process.env.S3_SECRET_KEY ??
      process.env.MINIO_ROOT_PASSWORD ??
      ''
    ).trim();
    const bucket = (process.env.S3_BUCKET ?? 'plentywise').trim();
    const region = (process.env.S3_REGION ?? 'us-east-1').trim();
    this.localRoot = (
      process.env.UPLOAD_ROOT ?? join(process.cwd(), '.data', 'uploads')
    ).trim();

    if (!endpoint || !accessKeyId || !secretAccessKey) {
      this.client = null;
      this.bucket = null;
      return;
    }

    this.bucket = bucket;
    this.client = new S3Client({
      region,
      endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  isConfigured(): boolean {
    return true;
  }

  usesObjectStore(): boolean {
    return Boolean(this.client && this.bucket);
  }

  async putObject(input: {
    tenantId: string;
    prefix: string;
    body: Buffer | string;
    contentType: string;
    filename?: string;
  }): Promise<{ key: string; bucket: string; storage: 's3' | 'local' }> {
    const safeName = (input.filename ?? 'upload.bin').replace(/[^\w.\-]+/g, '_').slice(0, 120);
    const key = `${input.tenantId}/${input.prefix}/${Date.now()}-${randomBytes(4).toString('hex')}-${safeName}`;
    const body = typeof input.body === 'string' ? Buffer.from(input.body, 'utf8') : input.body;

    if (this.client && this.bucket) {
      try {
        await this.client.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: key,
            Body: body,
            ContentType: input.contentType,
          }),
        );
        return { key, bucket: this.bucket, storage: 's3' };
      } catch (error) {
        this.logger.warn(
          `Object storage put failed, falling back to local disk: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    const absolute = this.localPathForKey(key);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, body);
    return { key, bucket: 'local', storage: 'local' };
  }

  async getObject(key: string): Promise<{ body: Buffer; contentType: string }> {
    const safeKey = this.assertSafeKey(key);

    if (this.client && this.bucket) {
      try {
        const result = await this.client.send(
          new GetObjectCommand({
            Bucket: this.bucket,
            Key: safeKey,
          }),
        );
        const bytes = await this.streamToBuffer(result.Body as Readable | undefined);
        return {
          body: bytes,
          contentType: result.ContentType || this.guessContentType(safeKey),
        };
      } catch (error) {
        this.logger.warn(
          `Object storage get failed, trying local disk: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    const absolute = this.localPathForKey(safeKey);
    if (!existsSync(absolute)) {
      throw new NotFoundException('Media file not found');
    }
    return {
      body: await readFile(absolute),
      contentType: this.guessContentType(safeKey),
    };
  }

  openLocalStream(key: string) {
    const absolute = this.localPathForKey(this.assertSafeKey(key));
    if (!existsSync(absolute)) {
      throw new NotFoundException('Media file not found');
    }
    return createReadStream(absolute);
  }

  private localPathForKey(key: string) {
    const absolute = normalize(join(this.localRoot, key));
    const root = normalize(this.localRoot + sep);
    if (!absolute.startsWith(root) && absolute !== normalize(this.localRoot)) {
      throw new ServiceUnavailableException('Invalid media path');
    }
    return absolute;
  }

  private assertSafeKey(key: string) {
    const trimmed = key.trim().replace(/^\/+/, '');
    if (!trimmed || trimmed.includes('..') || trimmed.includes('\\')) {
      throw new NotFoundException('Media file not found');
    }
    return trimmed;
  }

  private guessContentType(key: string) {
    const lower = key.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.svg')) return 'image/svg+xml';
    return 'application/octet-stream';
  }

  private async streamToBuffer(stream: Readable | undefined): Promise<Buffer> {
    if (!stream) {
      return Buffer.alloc(0);
    }
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
}
