import { Injectable, Optional } from '@nestjs/common';
import { S3Client } from 'bun';

import { requiredEnv } from '../common/config';

export class StorageObjectNotFoundError extends Error {
  constructor(public readonly s3Key: string) {
    super(`Object not found in storage: ${s3Key}`);
    this.name = 'StorageObjectNotFoundError';
  }
}

export interface StoredObject {
  s3Key: string;
  url: string;
  sizeBytes: number;
}

export function buildDerivativeKey(photoItemId: string, file: string): string {
  return `derivatives/${photoItemId}/${file}`;
}

export function buildPublicUrl(
  publicUrl: string,
  bucket: string,
  s3Key: string,
): string {
  return `${publicUrl.replace(/\/+$/, '')}/${bucket}/${s3Key}`;
}

function isNoSuchKeyError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code =
    'code' in err && typeof err.code === 'string' ? err.code : undefined;
  return code === 'NoSuchKey' || err.message.includes('NoSuchKey');
}

@Injectable()
export class ObjectStorageService {
  private readonly client: S3Client;
  private readonly endpoint: string;
  private readonly publicUrl: string;
  private readonly bucket: string;

  // Client injectable for tests; production default builds from env.
  // @Optional: no S3Client provider is registered on purpose.
  constructor(@Optional() client?: S3Client) {
    this.endpoint = requiredEnv('S3_ENDPOINT');
    this.publicUrl = requiredEnv('S3_PUBLIC_URL');
    this.bucket = requiredEnv('S3_BUCKET');
    this.client =
      client ??
      new S3Client({
        accessKeyId: requiredEnv('S3_ACCESS_KEY'),
        secretAccessKey: requiredEnv('S3_SECRET_KEY'),
        bucket: this.bucket,
        endpoint: this.endpoint,
        // Bun defaults to path-style; only AWS-style deployments opt out.
        virtualHostedStyle: requiredEnv('S3_FORCE_PATH_STYLE') === 'false',
      });
  }

  async getObject(s3Key: string): Promise<Buffer> {
    const file = this.client.file(s3Key);
    if (!(await file.exists())) {
      throw new StorageObjectNotFoundError(s3Key);
    }
    try {
      return Buffer.from(await file.arrayBuffer());
    } catch (err) {
      if (isNoSuchKeyError(err)) {
        throw new StorageObjectNotFoundError(s3Key);
      }
      throw err;
    }
  }

  async putObject(
    s3Key: string,
    data: Uint8Array,
    contentType: string,
  ): Promise<StoredObject> {
    await this.client.write(s3Key, data, { type: contentType });
    return {
      s3Key,
      url: buildPublicUrl(this.publicUrl, this.bucket, s3Key),
      sizeBytes: data.byteLength,
    };
  }
}
