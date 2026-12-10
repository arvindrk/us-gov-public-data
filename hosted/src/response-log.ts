/**
 * Keeps every upstream response body in S3-compatible object storage (Neon's,
 * in the public deployment), so the data behind a tool call can be found from
 * its usage row: tool_calls.sources[].responseKey.
 *
 * Nothing here runs on a tool call's path. The client only queues the body;
 * redaction, gzip and the upload start on a later turn of the event loop. The
 * queue holds a bounded number of body bytes: past that, responses are dropped
 * and counted. Failed uploads are logged and dropped. Objects never expire;
 * keys start with the date, so a retention rule can be added later.
 */

import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { gzip as gzipCallback } from "node:zlib";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { log } from "../../dist/server/logger.js";
import { configuredEnv } from "../../dist/shared/env.js";
import { setResponseSink, type ResponseSink, type UpstreamResponse } from "../../dist/shared/response-sink.js";

const gzip = promisify(gzipCallback);

/** Stores one gzipped body under `key`. */
export type PutObject = (key: string, body: Buffer, contentType: string | null) => Promise<void>;

export interface UploaderOptions {
  /** Most body bytes queued or uploading at once. */
  maxQueuedBytes: number;
  /** Uploads in flight at once. */
  concurrency: number;
  /** How long close() waits for the queue to drain. Docker's stop timeout is 10s. */
  closeTimeoutMs: number;
  log: (message: string) => void;
}

export const DEFAULT_UPLOADER_OPTIONS: UploaderOptions = {
  maxQueuedBytes: 64 * 1024 * 1024,
  concurrency: 4,
  closeTimeoutMs: 8_000,
  log: message => log.warn(message),
};

/** Object key for a body received at `fetchedAt`: responses/YYYY/MM/DD/<id>.gz, in UTC. */
export function responseKey(fetchedAt: number, id: string = randomUUID()): string {
  return `responses/${new Date(fetchedAt).toISOString().slice(0, 10).replaceAll("-", "/")}/${id}.gz`;
}

interface Upload {
  key: string;
  response: UpstreamResponse;
}

export class ResponseUploader implements ResponseSink {
  private readonly queue: Upload[] = [];
  private readonly options: UploaderOptions;
  private queuedBytes = 0;
  private active = 0;
  private dropped = 0;
  private scheduled = false;
  private closed = false;
  private onIdle: (() => void) | undefined;

  constructor(
    private readonly put: PutObject,
    options: Partial<UploaderOptions> = {},
  ) {
    this.options = { ...DEFAULT_UPLOADER_OPTIONS, ...options };
  }

  capture(response: UpstreamResponse): string | undefined {
    if (this.closed) return undefined;
    if (this.queuedBytes + response.bytes > this.options.maxQueuedBytes) {
      if (this.dropped++ === 0) this.options.log("responses: the upload queue is full; dropping responses until it drains");
      return undefined;
    }
    const key = responseKey(response.fetchedAt);
    this.queue.push({ key, response });
    this.queuedBytes += response.bytes;
    // Start after the tool call has its result.
    if (!this.scheduled) {
      this.scheduled = true;
      setImmediate(() => {
        this.scheduled = false;
        this.pump();
      });
    }
    return key;
  }

  /** Stops taking responses and waits, up to closeTimeoutMs, for the queued ones to be stored. */
  async close(): Promise<void> {
    this.closed = true;
    const idle = new Promise<void>(resolve => { this.onIdle = resolve; });
    this.pump();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>(resolve => { timer = setTimeout(resolve, this.options.closeTimeoutMs); });
    await Promise.race([idle, timeout]);
    clearTimeout(timer);
    const left = this.queue.length + this.active;
    if (left) this.options.log(`responses: ${left} responses were not stored before shutdown`);
  }

  private pump(): void {
    while (this.active < this.options.concurrency && this.queue.length) {
      const upload = this.queue.shift() as Upload;
      this.active++;
      void this.upload(upload).finally(() => {
        this.active--;
        this.queuedBytes -= upload.response.bytes;
        this.pump();
      });
    }
    if (this.active || this.queue.length) return;
    if (this.dropped) {
      this.options.log(`responses: dropped ${this.dropped} responses while the upload queue was full`);
      this.dropped = 0;
    }
    this.onIdle?.();
  }

  private async upload({ key, response }: Upload): Promise<void> {
    try {
      await this.put(key, await gzip(response.body()), response.contentType);
    } catch (error) {
      this.options.log(`responses: storing ${key} (${response.url}) failed: ${(error as Error).message}`);
    }
  }
}

/** Stores bodies in `bucket`, gzip-encoded, with the upstream Content-Type. */
export function s3PutObject(client: S3Client, bucket: string): PutObject {
  return async (key, body, contentType) => {
    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentEncoding: "gzip",
      ...(contentType ? { ContentType: contentType } : {}),
    }));
  };
}

/** Settings read from the environment, named as Neon's storage connection settings are. */
const STORAGE_SETTINGS = ["AWS_ENDPOINT_URL_S3", "AWS_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"] as const;

/**
 * Registers the uploader with the client when this is a public server with a
 * bucket and storage credentials configured. Credentials are passed
 * explicitly, so the S3 client never falls back to the host's own AWS role.
 */
export function startResponseLog(env: NodeJS.ProcessEnv = process.env): ResponseUploader | undefined {
  const bucket = configuredEnv("UPSTREAM_RESPONSES_BUCKET", env);
  if (env.MCP_PUBLIC !== "1" || !bucket) return undefined;
  const [endpoint, region, accessKeyId, secretAccessKey] = STORAGE_SETTINGS.map(name => configuredEnv(name, env));
  if (!endpoint || !region || !accessKeyId || !secretAccessKey) {
    const missing = STORAGE_SETTINGS.filter(name => !configuredEnv(name, env));
    log.warn(`Upstream response storage: off (UPSTREAM_RESPONSES_BUCKET is set, but not ${missing.join(", ")})`);
    return undefined;
  }
  const client = new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    // As Neon's storage docs configure it: checksums only where an operation requires one.
    requestChecksumCalculation: "WHEN_REQUIRED",
    // A stalled upload would otherwise hold its queue slot indefinitely.
    requestHandler: { requestTimeout: 30_000 },
  });
  const uploader = new ResponseUploader(s3PutObject(client, bucket));
  setResponseSink(uploader);
  log.info(`Upstream response storage: on (bucket ${bucket})`);
  return uploader;
}
