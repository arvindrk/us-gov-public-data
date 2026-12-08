/**
 * Removes credentials from text that leaves the server. Some upstream APIs
 * echo the request URL, API key included, in their error responses, and
 * those messages reach callers and the usage log.
 */

export const REDACTED = "[redacted]";

/** Shorter values could be ordinary words or numbers; real keys are longer. */
const MIN_SECRET_LENGTH = 6;

/** Replaces every secret in `text`, as written or URL-encoded, with [redacted]. */
export function redactSecrets(text: string, secrets: Iterable<string>): string {
  let result = text;
  for (const secret of secrets) {
    if (secret.length < MIN_SECRET_LENGTH) continue;
    for (const form of new Set([secret, encodeURIComponent(secret)])) result = result.split(form).join(REDACTED);
  }
  return result;
}
