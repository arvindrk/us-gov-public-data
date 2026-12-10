/**
 * OpenTelemetry spans for the stages of a request. Only @opentelemetry/api is
 * used here: unless the application registers an OpenTelemetry SDK, every span
 * is a no-op, so SDK users and the server with telemetry off record nothing.
 * Internal: not part of the package's exports.
 */

import { SpanStatusCode, trace, type Attributes, type Span } from "@opentelemetry/api";
import { PACKAGE_VERSION } from "./version.js";

const tracer = trace.getTracer("us-gov-public-data", PACKAGE_VERSION);

function fail(span: Span, error: unknown): void {
  span.recordException(error instanceof Error ? error : String(error));
  span.setStatus({ code: SpanStatusCode.ERROR, message: error instanceof Error ? error.message : String(error) });
}

/**
 * Run `fn` as the active span `name`. The span ends when `fn` returns, or when
 * its promise settles; an error marks it failed and is rethrown.
 */
export function withSpan<T>(name: string, attributes: Attributes, fn: (span: Span) => T): T {
  return tracer.startActiveSpan(name, { attributes }, span => {
    try {
      const result = fn(span);
      if (!(result instanceof Promise)) {
        span.end();
        return result;
      }
      return result.then(
        value => { span.end(); return value; },
        (error: unknown) => { fail(span, error); span.end(); throw error; },
      ) as T;
    } catch (error) {
      fail(span, error);
      span.end();
      throw error;
    }
  });
}
