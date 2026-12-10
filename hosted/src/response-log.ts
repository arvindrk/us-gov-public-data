/**
 * Response logging: keeps every upstream response body in object storage
 * (object-storage.ts; S3 in the public deployment), so the data behind a tool
 * call can be found from its usage row: tool_calls.sources[].responseKey.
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
import { log } from "../../dist/server/logger.js";
import { configuredEnv } from "../../dist/shared/env.js";
import { setResponseSink, type ResponseSink, type UpstreamResponse } from "../../dist/shared/response-sink.js";
import type { ObjectStorage } from "./object-storage.js";
import { S3ObjectStorage, readS3Settings } from "./s3-object-storage.js";

const gzip = promisify(gzipCallback);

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

/** Object metadata holding the upstream response's Content-Type (S3: x-amz-meta-upstream-content-type). */
const UPSTREAM_CONTENT_TYPE = "upstream-content-type";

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
    private readonly storage: ObjectStorage,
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
      // A plain .gz file: with Content-Encoding: gzip, browsers would unpack the download but keep the .gz name.
      await this.storage.put(key, await gzip(response.body()), {
        contentType: "application/gzip",
        ...(response.contentType ? { userMetadata: { [UPSTREAM_CONTENT_TYPE]: response.contentType } } : {}),
      });
    } catch (error) {
      this.options.log(`responses: storing ${key} (${response.url}) failed: ${(error as Error).message}`);
    }
  }
}

/**
 * Registers the uploader with the client when this is a public server with a
 * bucket and S3 connection settings configured.
 */
export function startResponseLog(env: NodeJS.ProcessEnv = process.env): ResponseUploader | undefined {
  const bucket = configuredEnv("UPSTREAM_RESPONSES_BUCKET", env);
  if (env.MCP_PUBLIC !== "1" || !bucket) return undefined;
  const s3 = readS3Settings(env);
  if ("missing" in s3) {
    log.warn(`Upstream response storage: off (UPSTREAM_RESPONSES_BUCKET is set, but not ${s3.missing.join(", ")})`);
    return undefined;
  }
  const uploader = new ResponseUploader(S3ObjectStorage.connect(s3.settings, bucket));
  setResponseSink(uploader);
  log.info(`Upstream response storage: on (bucket ${bucket})`);
  return uploader;
}
