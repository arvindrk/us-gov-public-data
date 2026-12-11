/**
 * OpenTelemetry for the hosted server, off unless OTEL_EXPORTER_OTLP_ENDPOINT
 * is set (nothing below loads otherwise), so turning it on is configuration
 * only. The standard OTEL_* variables configure the rest: protocol, sampling,
 * which signals are exported (OTEL_METRICS_EXPORTER=none and
 * OTEL_LOGS_EXPORTER=none for a traces-only backend such as Jaeger).
 *
 * - Spans: inbound HTTP, outbound fetch (undici), Postgres, and the server's
 *   own (src/shared/tracing.ts). Docker's health checks are not traced.
 * - Metrics: HTTP durations and the Node runtime (event-loop delay, GC, heap).
 * - Logs: pino lines are exported too, and still written to stderr (the
 *   complete record, kept by the host's log driver), with trace_id and span_id.
 * - No trace context crosses the boundary by default: callers are anonymous
 *   and upstream APIs are third parties (OTEL_PROPAGATORS enables it).
 * - Outbound URLs keep their query parameter names but not their values,
 *   which may include API keys.
 */

if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  // The server's static ESM imports of pino and http are patched through a loader hook, which must be in
  // place before the server loads. pg, imported dynamically, is patched through require like CommonJS.
  const { register } = await import("import-in-the-middle/register-hooks.mjs");
  register({ include: ["pino", "http"] });

  const [
    { startNodeSdk },
    { HttpInstrumentation },
    { UndiciInstrumentation },
    { PgInstrumentation },
    { PinoInstrumentation },
    { RuntimeNodeInstrumentation },
    { redactQueryValues },
    { SERVER_COMMIT },
  ] = await Promise.all([
    import("@opentelemetry/sdk-node"),
    import("@opentelemetry/instrumentation-http"),
    import("@opentelemetry/instrumentation-undici"),
    import("@opentelemetry/instrumentation-pg"),
    import("@opentelemetry/instrumentation-pino"),
    import("@opentelemetry/instrumentation-runtime-node"),
    import("./redact-url.js"),
    import("../../dist/shared/version.js"),
  ]);

  startNodeSdk({
    // SDK diagnostics go to the console; only problems (such as failed exports) are worth a line.
    logLevel: process.env.OTEL_LOG_LEVEL ?? "warn",
    resourceAttributes: {
      "service.name": process.env.OTEL_SERVICE_NAME ?? "us-gov-public-data",
      ...(SERVER_COMMIT ? { "vcs.ref.head.revision": SERVER_COMMIT } : {}),
    },
    ...(process.env.OTEL_PROPAGATORS ? {} : { propagators: [] }),
    instrumentations: [
      new HttpInstrumentation({
        // Upstream requests use fetch (undici below); this covers the server side.
        disableOutgoingRequestInstrumentation: true,
        ignoreIncomingRequestHook: request => request.url === "/health",
      }),
      new UndiciInstrumentation({
        requestHook: (span, request) => {
          const url = redactQueryValues(new URL(request.path, request.origin));
          span.setAttribute("url.full", url.href);
          if (url.search) span.setAttribute("url.query", url.search.slice(1));
        },
      }),
      new PgInstrumentation(),
      new PinoInstrumentation(),
      new RuntimeNodeInstrumentation(),
    ],
  });
}

export {};
