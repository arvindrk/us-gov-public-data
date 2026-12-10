/**
 * Where upstream response bodies go to be kept. Off unless the server
 * registers a sink: the public deployment stores them in object storage
 * (hosted/), and the SDK never registers one.
 *
 * The client calls `capture` on the request path, so a sink must only queue
 * the response and return; the body is redacted when the sink asks for it.
 */

export interface UpstreamResponse {
  /** Request URL without credentials. */
  url: string;
  /** When the body was received (epoch ms). */
  fetchedAt: number;
  /** The response's Content-Type header, when it has one. */
  contentType: string | null;
  /** Size of the body in UTF-8 bytes, as received. */
  bytes: number;
  /** The body with the client's credentials removed. */
  body(): string;
}

export interface ResponseSink {
  /** Queues the response; returns the key it will be stored under, or undefined when it was dropped. */
  capture(response: UpstreamResponse): string | undefined;
  /** Stores what is queued. */
  close(): Promise<void>;
}

let current: ResponseSink | undefined;

export function setResponseSink(sink: ResponseSink | undefined): void {
  current = sink;
}

export function responseSink(): ResponseSink | undefined {
  return current;
}
