/**
 * Without an OpenTelemetry SDK (SDK users, and the hosted server unless
 * OTEL_EXPORTER_OTLP_ENDPOINT is set) spans are no-ops and change nothing.
 */

import { ProxyTracerProvider, trace } from "@opentelemetry/api";
import { describe, expect, it } from "vitest";
import { redactQueryValues } from "../hosted/src/redact-url.js";
import { withSpan } from "../src/shared/tracing.js";

describe("withSpan without an SDK", () => {
  it("returns what the function returns, sync or async, and rethrows its errors", async () => {
    expect(withSpan("s", {}, span => span.isRecording())).toBe(false);
    await expect(withSpan("s", {}, async () => 42)).resolves.toBe(42);
    await expect(withSpan("s", {}, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(() => withSpan("s", {}, () => { throw new Error("sync boom"); })).toThrow("sync boom");
  });
});

describe("hosted telemetry", () => {
  it("registers nothing when OTEL_EXPORTER_OTLP_ENDPOINT is unset", async () => {
    delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    await import("../hosted/src/telemetry.js");
    const provider = trace.getTracerProvider();
    expect(provider).toBeInstanceOf(ProxyTracerProvider);
    expect((provider as ProxyTracerProvider).getDelegate().constructor.name).toBe("NoopTracerProvider");
  });

  it("keeps outbound query parameter names but not their values", () => {
    const url = redactQueryValues(new URL("https://api.test/v1/series?api_key=secret&series_id=GDP&facets[x][]=a&facets[x][]=b"));
    expect(url.href).toBe("https://api.test/v1/series?api_key=REDACTED&series_id=REDACTED&facets%5Bx%5D%5B%5D=REDACTED&facets%5Bx%5D%5B%5D=REDACTED");
    expect(redactQueryValues(new URL("https://api.test/v1/a")).href).toBe("https://api.test/v1/a");
  });
});
