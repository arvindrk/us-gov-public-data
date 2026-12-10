/**
 * Storing upstream response bodies in object storage (hosted/src/response-log.ts).
 */

import { gunzipSync } from "node:zlib";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { mockClient } from "aws-sdk-client-mock";
import { afterEach, describe, expect, it, vi } from "vitest";
import { log } from "../../dist/server/logger.js";
import { responseSink, setResponseSink, type UpstreamResponse } from "../../dist/shared/response-sink.js";
import { ResponseUploader, responseKey, s3PutObject, startResponseLog, type PutObject } from "../src/response-log.js";

afterEach(() => {
  setResponseSink(undefined);
  vi.restoreAllMocks();
});

const turn = () => new Promise(resolve => setImmediate(resolve));

function response(body: string, extra: Partial<UpstreamResponse> = {}): UpstreamResponse {
  return { url: "https://api.test/v1/x", fetchedAt: Date.UTC(2026, 11, 9, 23, 59), contentType: "application/json", bytes: Buffer.byteLength(body), body: () => body, ...extra };
}

/** A put whose uploads finish only when the test says so. */
function heldPut() {
  const pending: { key: string; body: Buffer; contentType: string | null; finish: (error?: Error) => void }[] = [];
  const put: PutObject = (key, body, contentType) => new Promise((resolve, reject) => {
    pending.push({ key, body, contentType, finish: error => (error ? reject(error) : resolve()) });
  });
  return { put, pending };
}

describe("responseKey", () => {
  it("prefixes the id with the UTC date", () => {
    expect(responseKey(Date.UTC(2026, 0, 2, 23, 30), "abc")).toBe("responses/2026/01/02/abc.gz");
  });
});

describe("ResponseUploader", () => {
  it("uploads the redacted body gzipped, after the call that captured it", async () => {
    const { put, pending } = heldPut();
    const body = vi.fn(() => '{"key":"[redacted]"}');
    const uploader = new ResponseUploader(put, { log: () => {} });

    const key = uploader.capture(response("", { body, bytes: 20 }));

    expect(key).toMatch(/^responses\/2026\/12\/09\/[0-9a-f-]{36}\.gz$/);
    expect(body).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    expect(pending[0]).toMatchObject({ key, contentType: "application/json" });
    expect(gunzipSync(pending[0].body).toString()).toBe('{"key":"[redacted]"}');
  });

  it("runs at most `concurrency` uploads at once", async () => {
    const { put, pending } = heldPut();
    const uploader = new ResponseUploader(put, { concurrency: 2, log: () => {} });
    for (let i = 0; i < 5; i++) uploader.capture(response(`${i}`));
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    pending[0].finish();
    await vi.waitFor(() => expect(pending).toHaveLength(3));
  });

  it("drops responses past the byte cap, counts them, and takes more once there is room", async () => {
    const { put, pending } = heldPut();
    const messages: string[] = [];
    const uploader = new ResponseUploader(put, { maxQueuedBytes: 10, log: m => messages.push(m) });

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
    const { put, pending } = heldPut();
    const messages: string[] = [];
    const uploader = new ResponseUploader(put, { concurrency: 1, log: m => messages.push(m) });
    const key = uploader.capture(response("a"));
    uploader.capture(response("b"));
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    pending[0].finish(new Error("503 SlowDown"));
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    expect(messages).toEqual([`responses: storing ${key} (https://api.test/v1/x) failed: 503 SlowDown`]);
  });

  it("stores what is queued on close, then takes nothing more", async () => {
    const stored: string[] = [];
    const uploader = new ResponseUploader(async key => { stored.push(key); }, { log: () => {} });
    const keys = [uploader.capture(response("a")), uploader.capture(response("b"))];
    await uploader.close();
    expect(stored.sort()).toEqual([...keys].sort());
    expect(uploader.capture(response("c"))).toBeUndefined();
  });

  it("gives up on close after the timeout and says how many were not stored", async () => {
    const { put } = heldPut();
    const messages: string[] = [];
    const uploader = new ResponseUploader(put, { concurrency: 1, closeTimeoutMs: 10, log: m => messages.push(m) });
    uploader.capture(response("a"));
    uploader.capture(response("b"));
    await uploader.close();
    expect(messages).toEqual(["responses: 2 responses were not stored before shutdown"]);
  });
});

describe("s3PutObject", () => {
  it("puts the body under the key, gzip-encoded, with the upstream Content-Type", async () => {
    const s3 = mockClient(S3Client);
    s3.on(PutObjectCommand).resolves({});
    const body = Buffer.from("gz");
    await s3PutObject(new S3Client({ region: "us-east-2" }), "responses-bucket")("responses/k.gz", body, "text/csv");
    expect(s3.commandCalls(PutObjectCommand)[0].args[0].input).toEqual({
      Bucket: "responses-bucket", Key: "responses/k.gz", Body: body, ContentEncoding: "gzip", ContentType: "text/csv",
    });
    s3.restore();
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
