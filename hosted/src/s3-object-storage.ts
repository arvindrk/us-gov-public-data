/**
 * ObjectStorage on any S3-compatible service (Neon Object Storage in the
 * public deployment). One instance writes to one bucket; the connection
 * settings are read from the environment, named as Neon's storage connection
 * details name them.
 */

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { configuredEnv } from "../../dist/shared/env.js";
import type { ObjectMetadata, ObjectStorage } from "./object-storage.js";

export interface S3Settings {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** Environment variables holding the connection settings, in S3Settings order. */
export const S3_SETTING_NAMES = ["AWS_ENDPOINT_URL_S3", "AWS_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"] as const;

/** The connection settings, or the names of the ones that aren't set. */
export function readS3Settings(env: NodeJS.ProcessEnv = process.env): { settings: S3Settings } | { missing: string[] } {
  const [endpoint, region, accessKeyId, secretAccessKey] = S3_SETTING_NAMES.map(name => configuredEnv(name, env));
  if (endpoint && region && accessKeyId && secretAccessKey) return { settings: { endpoint, region, accessKeyId, secretAccessKey } };
  return { missing: S3_SETTING_NAMES.filter(name => !configuredEnv(name, env)) };
}

export class S3ObjectStorage implements ObjectStorage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  /**
   * A client for `settings`. Credentials are passed explicitly, so it never
   * falls back to the host's own AWS role.
   */
  static connect(settings: S3Settings, bucket: string): S3ObjectStorage {
    const client = new S3Client({
      endpoint: settings.endpoint,
      region: settings.region,
      credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
      forcePathStyle: true,
      // As Neon's storage docs configure it: checksums only where an operation requires one.
      requestChecksumCalculation: "WHEN_REQUIRED",
      // A stalled request would otherwise wait indefinitely.
      requestHandler: { requestTimeout: 30_000 },
    });
    return new S3ObjectStorage(client, bucket);
  }

  async put(key: string, body: Buffer, metadata: ObjectMetadata = {}): Promise<void> {
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: body,
      ...(metadata.contentType ? { ContentType: metadata.contentType } : {}),
      ...(metadata.contentEncoding ? { ContentEncoding: metadata.contentEncoding } : {}),
    }));
  }
}
