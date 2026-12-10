/**
 * ObjectStorage on S3 (hosted/src/s3-object-storage.ts).
 */

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { mockClient } from "aws-sdk-client-mock";
import { afterEach, describe, expect, it } from "vitest";
import { S3ObjectStorage, readS3Settings } from "../src/s3-object-storage.js";

const s3 = mockClient(S3Client);

afterEach(() => s3.reset());

describe("S3ObjectStorage", () => {
  it("puts the body in its bucket with the given metadata", async () => {
    s3.on(PutObjectCommand).resolves({});
    const body = Buffer.from("gz");
    await new S3ObjectStorage(new S3Client({ region: "us-east-2" }), "responses").put("a/b.gz", body, { contentType: "application/gzip", userMetadata: { "upstream-content-type": "text/csv" } });
    expect(s3.commandCalls(PutObjectCommand)[0].args[0].input).toEqual({
      Bucket: "responses", Key: "a/b.gz", Body: body, ContentType: "application/gzip", Metadata: { "upstream-content-type": "text/csv" },
    });
  });

  it("sends no metadata it wasn't given", async () => {
    s3.on(PutObjectCommand).resolves({});
    await new S3ObjectStorage(new S3Client({ region: "us-east-2" }), "responses").put("k", Buffer.from(""));
    expect(s3.commandCalls(PutObjectCommand)[0].args[0].input).toEqual({ Bucket: "responses", Key: "k", Body: Buffer.from("") });
  });

  it("connects with the settings it is given, not the host's AWS identity", async () => {
    const storage = S3ObjectStorage.connect(
      { endpoint: "https://br-x.storage.c-1.us-east-2.aws.neon.tech", region: "us-east-2", accessKeyId: "token-id", secretAccessKey: "nsk_live_secret" },
      "responses",
    );
    const config = (storage as unknown as { client: S3Client }).client.config;
    expect(await config.credentials()).toMatchObject({ accessKeyId: "token-id", secretAccessKey: "nsk_live_secret" });
    expect(await config.region()).toBe("us-east-2");
    expect(config.forcePathStyle).toBe(true);
  });
});

describe("readS3Settings", () => {
  const env = {
    AWS_ENDPOINT_URL_S3: "https://br-x.storage.c-1.us-east-2.aws.neon.tech",
    AWS_REGION: "us-east-2",
    AWS_ACCESS_KEY_ID: "token-id",
    AWS_SECRET_ACCESS_KEY: "nsk_live_secret",
  };

  it("reads all four settings", () => {
    expect(readS3Settings(env)).toEqual({
      settings: { endpoint: env.AWS_ENDPOINT_URL_S3, region: "us-east-2", accessKeyId: "token-id", secretAccessKey: "nsk_live_secret" },
    });
  });

  it("names the ones that aren't set", () => {
    expect(readS3Settings({ ...env, AWS_REGION: "", AWS_SECRET_ACCESS_KEY: undefined })).toEqual({ missing: ["AWS_REGION", "AWS_SECRET_ACCESS_KEY"] });
  });
});
