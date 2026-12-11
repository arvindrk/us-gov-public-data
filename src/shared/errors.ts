/**
 * Errors the SDK throws on purpose, so callers (and the server's usage log)
 * can tell a bad request from a failing upstream API without parsing text.
 */

/** The request breaks the API's documented rules, so it was not sent. */
export class InvalidRequestError extends Error {
  override name = "InvalidRequestError";
}

/** The API refused the request and the key it needs is not configured. */
export class MissingCredentialsError extends Error {
  override name = "MissingCredentialsError";
}

/**
 * The upstream API failed or refused the request. `status` is the HTTP status
 * that decided the failure, absent when no usable response arrived (network
 * error, timeout).
 */
export class UpstreamError extends Error {
  override name = "UpstreamError";

  constructor(message: string, readonly status?: number, options?: ErrorOptions) {
    super(message, options);
  }

  /** Might succeed if retried later; otherwise the same request fails the same way. */
  get transient(): boolean {
    return isTransientStatus(this.status);
  }
}

/** The client's own rate limit for the API can't serve the request before its deadline, so it was not sent. */
export class RateLimitedError extends UpstreamError {
  override name = "RateLimitedError";
}

/** No response, a timeout, rate limiting or a server error. */
export function isTransientStatus(status: number | undefined): boolean {
  return status === undefined || status === 408 || status === 429 || status >= 500;
}
