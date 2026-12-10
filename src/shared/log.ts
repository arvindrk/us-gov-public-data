/**
 * Where SDK code reports retries and warnings. Standalone SDK use prints the
 * message to stderr; the server points this at its own logger so every line
 * it writes is structured. Internal: not part of the package's exports.
 */

export interface SdkLogger {
  warn(fields: Record<string, unknown>, message: string): void;
  info(fields: Record<string, unknown>, message: string): void;
}

const stderrLogger: SdkLogger = {
  warn: (_fields, message) => console.error(message),
  info: (_fields, message) => console.error(message),
};

let current: SdkLogger = stderrLogger;

export function setSdkLogger(logger: SdkLogger): void {
  current = logger;
}

export function sdkLog(): SdkLogger {
  return current;
}
