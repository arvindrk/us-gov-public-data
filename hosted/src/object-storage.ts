/**
 * Where hosted features keep objects. Callers depend on this interface only;
 * S3ObjectStorage (s3-object-storage.ts) is the implementation in use.
 */

export interface ObjectMetadata {
  /** The stored object's Content-Type. */
  contentType?: string;
  /** User-defined metadata kept with the object (S3: x-amz-meta-*). ASCII names and values; never secrets. */
  userMetadata?: Record<string, string>;
}

export interface ObjectStorage {
  /** Stores `body` under `key`, replacing any object already there. */
  put(key: string, body: Buffer, metadata?: ObjectMetadata): Promise<void>;
}
