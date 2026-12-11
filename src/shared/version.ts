/**
 * Package version and default User-Agent, read from package.json so the
 * MCP server info and upstream requests always report the released version.
 */

import { readFileSync } from "node:fs";

export const REPOSITORY_URL = "https://github.com/arvindrk/us-gov-public-data";

function readPackageVersion(): string {
  try {
    // src/shared/ and dist/shared/ both sit two levels below the package root.
    const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf-8")) as { version?: unknown };
    if (typeof pkg.version === "string" && /^\d+\.\d+\.\d+/.test(pkg.version)) return pkg.version;
  } catch {
    // Unusual layout (e.g. a bundler that dropped package.json).
  }
  return "0.0.0";
}

/** The installed package version, e.g. "2026.9.14". */
export const PACKAGE_VERSION = readPackageVersion();

/** The commit a deployed image was built from (SERVER_COMMIT), or null outside one. A SHA-1 id (full or abbreviated) or a full SHA-256 id. */
export const SERVER_COMMIT = /^(?:[0-9a-f]{7,40}|[0-9a-f]{64})$/.test(process.env.SERVER_COMMIT ?? "") ? process.env.SERVER_COMMIT! : null;

/** User-Agent for upstream APIs that ask callers to identify themselves. */
export const USER_AGENT = `us-gov-public-data/${PACKAGE_VERSION} (+${REPOSITORY_URL})`;
