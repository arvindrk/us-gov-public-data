/**
 * The hosted preload (hosted/src/index.ts) must start telemetry before the server's logger exists,
 * so its lines carry trace_id and are exported over OTLP. Runs the built preload
 * (npm run build && npm run build -w hosted) against a local collector.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";

const script = `
import { trace } from "@opentelemetry/api";
import { log } from "./dist/server/logger.js";
trace.getTracer("test").startActiveSpan("span", span => { log.warn("inside a span"); span.end(); });
setTimeout(() => {}, 10_000);
`;

describe("hosted preload", () => {
  it("instruments the server's logger: trace_id on stderr, lines exported", async () => {
    const exportedLogs: string[] = [];
    const collector = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", chunk => chunks.push(chunk));
      request.on("end", () => {
        if (request.url === "/v1/logs") exportedLogs.push(Buffer.concat(chunks).toString());
        response.writeHead(200, { "content-type": "application/json" }).end("{}");
      });
    });
    collector.listen(0, "127.0.0.1");
    await once(collector, "listening");
    try {
      const child = spawn(process.execPath, ["--import", "./hosted/dist/index.js", "--input-type=module", "-e", script], {
        env: {
          PATH: process.env.PATH,
          OTEL_EXPORTER_OTLP_ENDPOINT: `http://127.0.0.1:${(collector.address() as AddressInfo).port}`,
          OTEL_EXPORTER_OTLP_PROTOCOL: "http/json",
          OTEL_METRICS_EXPORTER: "none",
          OTEL_BLRP_SCHEDULE_DELAY: "100",
        },
        stdio: ["ignore", "ignore", "pipe"],
      });
      let stderr = "";
      child.stderr.on("data", chunk => (stderr += chunk));
      // Log records are exported in batches, not flushed at exit: wait for one, then stop the child.
      const deadline = Date.now() + 5_000;
      while (exportedLogs.length === 0 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
      child.kill();
      if (child.exitCode === null && child.signalCode === null) await once(child, "exit");

      const line = stderr.split("\n").find(l => l.includes("inside a span"));
      expect(line && JSON.parse(line)).toHaveProperty("trace_id");
      expect(exportedLogs.join("\n")).toContain("inside a span");
    } finally {
      collector.close();
    }
  });
});
