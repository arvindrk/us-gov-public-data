/**
 * S3ObjectStorage's put deadline, against a real S3 client and local servers
 * (separate from s3-object-storage.test.ts, which mocks the client).
 */

import http from "node:http";
import type { AddressInfo } from "node:net";
import { S3Client } from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it } from "vitest";
import { S3ObjectStorage } from "../src/s3-object-storage.js";

describe("S3ObjectStorage against a store that stalls", () => {
  const servers: http.Server[] = [];
  afterEach(() => {
    for (const server of servers.splice(0)) {
      server.closeAllConnections();
      server.close();
    }
  });

  /** Storage on a local server, with a 300 ms deadline. */
  async function storageFor(handler: http.RequestListener): Promise<S3ObjectStorage> {
    const server = http.createServer(handler);
    servers.push(server);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const client = new S3Client({
      endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      region: "us-east-2",
      credentials: { accessKeyId: "id", secretAccessKey: "secret" },
      forcePathStyle: true,
    });
    return new S3ObjectStorage(client, "responses", 300);
  }

  async function settlesWithin(put: Promise<void>, ms: number): Promise<unknown> {
    return Promise.race([
      put.then(() => "resolved", (error: unknown) => error),
      new Promise(resolve => setTimeout(() => resolve("pending"), ms)),
    ]);
  }

  it("rejects a put the store never answers", async () => {
    const storage = await storageFor(() => {});
    expect(await settlesWithin(storage.put("k", Buffer.from("x")), 2_000)).toMatchObject({ message: "did not finish within 300 ms" });
  });

  it("rejects a put whose response never finishes", async () => {
    const storage = await storageFor((request, response) => {
      request.resume();
      request.on("end", () => {
        response.writeHead(200, { "content-length": "100" });
        const drip = setInterval(() => (response.destroyed ? clearInterval(drip) : response.write(" ")), 50);
      });
    });
    expect(await settlesWithin(storage.put("k", Buffer.from("x")), 2_000)).toMatchObject({ message: "did not finish within 300 ms" });
  });
});
