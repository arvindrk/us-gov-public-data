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

/** Most time one put may take, retries included. */
const PUT_TIMEOUT_MS = 30_000;

export class S3ObjectStorage implements ObjectStorage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
    private readonly timeoutMs: number = PUT_TIMEOUT_MS,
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
    });
    return new S3ObjectStorage(client, bucket);
  }

  /**
   * Rejects once timeoutMs has passed. The SDK's own timeouts end only some
   * stalls (none ends a response that never finishes), and its retries
   * multiply them.
   */
  async put(key: string, body: Buffer, metadata: ObjectMetadata = {}): Promise<void> {
    const deadline = AbortSignal.timeout(this.timeoutMs);
    try {
      await this.client.send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ...(metadata.contentType ? { ContentType: metadata.contentType } : {}),
        ...(metadata.userMetadata ? { Metadata: metadata.userMetadata } : {}),
      }), { abortSignal: deadline });
    } catch (error) {
      // The SDK reports only "Request aborted".
      if (deadline.aborted) throw new Error(`did not finish within ${this.timeoutMs} ms`, { cause: error });
      throw error;
    }
  }
}
