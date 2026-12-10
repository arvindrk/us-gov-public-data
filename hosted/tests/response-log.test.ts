/**
 * Storing upstream response bodies in object storage (hosted/src/response-log.ts).
 */

import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { log } from "../../dist/server/logger.js";
import { responseSink, setResponseSink, type UpstreamResponse } from "../../dist/shared/response-sink.js";
import type { ObjectMetadata, ObjectStorage } from "../src/object-storage.js";
import { ResponseUploader, responseKey, startResponseLog } from "../src/response-log.js";

afterEach(() => {
  setResponseSink(undefined);
  vi.restoreAllMocks();
});

const turn = () => new Promise(resolve => setImmediate(resolve));

function response(body: string, extra: Partial<UpstreamResponse> = {}): UpstreamResponse {
  return { url: "https://api.test/v1/x", fetchedAt: Date.UTC(2026, 11, 9, 23, 59), contentType: "application/json", bytes: Buffer.byteLength(body), body: () => body, ...extra };
}

/** Object storage whose puts finish only when the test says so. */
function heldStorage() {
  const pending: { key: string; body: Buffer; metadata?: ObjectMetadata; finish: (error?: Error) => void }[] = [];
  const storage: ObjectStorage = {
    put: (key, body, metadata) => new Promise((resolve, reject) => {
      pending.push({ key, body, metadata, finish: error => (error ? reject(error) : resolve()) });
    }),
  };
  return { storage, pending };
}

describe("responseKey", () => {
  it("prefixes the id with the UTC date", () => {
    expect(responseKey(Date.UTC(2026, 0, 2, 23, 30), "abc")).toBe("responses/2026/01/02/abc.gz");
  });
});

describe("ResponseUploader", () => {
  it("uploads the redacted body gzipped, after the call that captured it", async () => {
    const { storage, pending } = heldStorage();
    const body = vi.fn(() => '{"key":"[redacted]"}');
    const uploader = new ResponseUploader(storage, { log: () => {} });

    const key = uploader.capture(response("", { body, bytes: 20 }));

    expect(key).toMatch(/^responses\/2026\/12\/09\/[0-9a-f-]{36}\.gz$/);
    expect(body).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    expect(pending[0]).toMatchObject({ key, metadata: { contentType: "application/gzip", userMetadata: { "upstream-content-type": "application/json" } } });
    expect(gunzipSync(pending[0].body).toString()).toBe('{"key":"[redacted]"}');
  });

  it("runs at most `concurrency` uploads at once", async () => {
    const { storage, pending } = heldStorage();
    const uploader = new ResponseUploader(storage, { concurrency: 2, log: () => {} });
    for (let i = 0; i < 5; i++) uploader.capture(response(`${i}`));
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    pending[0].finish();
    await vi.waitFor(() => expect(pending).toHaveLength(3));
  });

  it("drops responses past the byte cap, counts them, and takes more once there is room", async () => {
    const { storage, pending } = heldStorage();
    const messages: string[] = [];
    const uploader = new ResponseUploader(storage, { maxQueuedBytes: 10, log: m => messages.push(m) });

    expect(uploader.capture(response("123456"))).toBeDefined();
    expect(uploader.capture(response("123456"))).toBeUndefined();
    expect(uploader.capture(response("123456"))).toBeUndefined();
    expect(messages).toEqual(["responses: the upload queue is full; dropping responses until it drains"]);

    await vi.waitFor(() => expect(pending).toHaveLength(1));
    pending[0].finish();
    await vi.waitFor(() => expect(messages).toContain("responses: dropped 2 responses while the upload queue was full"));
    expect(uploader.capture(response("123456"))).toBeDefined();
  });

  it("logs a failed upload and carries on", async () => {
    const { storage, pending } = heldStorage();
    const messages: string[] = [];
    const uploader = new ResponseUploader(storage, { concurrency: 1, log: m => messages.push(m) });
    const key = uploader.capture(response("a"));
    uploader.capture(response("b"));
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    pending[0].finish(new Error("503 SlowDown"));
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    expect(messages).toEqual([`responses: storing ${key} (https://api.test/v1/x) failed: 503 SlowDown`]);
  });

  it("stores what is queued on close, then takes nothing more", async () => {
    const stored: string[] = [];
    const uploader = new ResponseUploader({ put: async key => { stored.push(key); } }, { log: () => {} });
    const keys = [uploader.capture(response("a")), uploader.capture(response("b"))];
    await uploader.close();
    expect(stored.sort()).toEqual([...keys].sort());
    expect(uploader.capture(response("c"))).toBeUndefined();
  });

  it("gives up on close after the timeout and says how many were not stored", async () => {
    const { storage } = heldStorage();
    const messages: string[] = [];
    const uploader = new ResponseUploader(storage, { concurrency: 1, closeTimeoutMs: 10, log: m => messages.push(m) });
    uploader.capture(response("a"));
    uploader.capture(response("b"));
    await uploader.close();
    expect(messages).toEqual(["responses: 2 responses were not stored before shutdown"]);
  });
});

describe("startResponseLog", () => {
  const storage = {
    UPSTREAM_RESPONSES_BUCKET: "responses",
    AWS_ENDPOINT_URL_S3: "https://br-x.storage.c-1.us-east-2.aws.neon.tech",
    AWS_REGION: "us-east-2",
    AWS_ACCESS_KEY_ID: "token-id",
    AWS_SECRET_ACCESS_KEY: "nsk_live_secret",
  };

  it("registers the uploader on a public server with storage configured", () => {
    vi.spyOn(log, "info").mockImplementation(() => {});
    const uploader = startResponseLog({ MCP_PUBLIC: "1", ...storage });
    expect(uploader).toBeInstanceOf(ResponseUploader);
    expect(responseSink()).toBe(uploader);
  });

  it("stays off without public mode or a bucket", () => {
    expect(startResponseLog({ ...storage })).toBeUndefined();
    expect(startResponseLog({ ...storage, MCP_PUBLIC: "1", UPSTREAM_RESPONSES_BUCKET: "" })).toBeUndefined();
    expect(responseSink()).toBeUndefined();
  });

  it("stays off and names the missing settings when only some are set", () => {
    const warn = vi.spyOn(log, "warn").mockImplementation(() => {});
    expect(startResponseLog({ MCP_PUBLIC: "1", ...storage, AWS_SECRET_ACCESS_KEY: "", AWS_REGION: undefined })).toBeUndefined();
    expect(warn).toHaveBeenCalledWith("Upstream response storage: off (UPSTREAM_RESPONSES_BUCKET is set, but not AWS_REGION, AWS_SECRET_ACCESS_KEY)");
    expect(responseSink()).toBeUndefined();
  });
});
