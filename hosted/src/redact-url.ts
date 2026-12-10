/** The URL with every query value replaced: some upstream APIs take their key as a query parameter. */
export function redactQueryValues(url: URL): URL {
  const redacted = new URL(url);
  redacted.search = new URLSearchParams([...url.searchParams.keys()].map(key => [key, "REDACTED"])).toString();
  return redacted;
}
