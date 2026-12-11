/**
 * The version reported to MCP clients and in User-Agents comes from package.json.
 */

import { readFileSync } from "node:fs";
import { describe, it, expect, vi, afterEach } from "vitest";
import { PACKAGE_VERSION, SERVER_COMMIT, USER_AGENT } from "../src/shared/version.js";

const pkgVersion = (JSON.parse(readFileSync("package.json", "utf-8")) as { version: string }).version;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

function captureUserAgents() {
  const agents: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    agents.push((init?.headers as Record<string, string> | undefined)?.["User-Agent"] ?? "");
    return new Response("{}", { status: 200 });
  }));
  return agents;
}

describe("package version", () => {
  it("matches package.json", () => {
    expect(PACKAGE_VERSION).toBe(pkgVersion);
    expect(USER_AGENT).toBe(`us-gov-public-data/${pkgVersion} (+https://github.com/arvindrk/us-gov-public-data)`);
  });

  it("is used in the NWS default User-Agent, which NWS_USER_AGENT overrides", async () => {
    let agents = captureUserAgents();
    await (await import("../src/apis/nws/sdk.js")).getActiveAlerts({ area: "VA" }).catch(() => {});
    expect(agents[0]).toBe(USER_AGENT);

    vi.resetModules();
    vi.stubEnv("NWS_USER_AGENT", "(weather-dashboard.test, ops@weather-dashboard.test)");
    agents = captureUserAgents();
    await (await import("../src/apis/nws/sdk.js")).getActiveAlerts({ area: "MD" }).catch(() => {});
    expect(agents[0]).toBe("(weather-dashboard.test, ops@weather-dashboard.test)");
  });

  it("is used in the SEC User-Agent", async () => {
    vi.stubEnv("SEC_CONTACT_EMAIL", "analyst@agency.test");
    const agents = captureUserAgents();
    await (await import("../src/apis/sec/sdk.js")).getCompanyFacts("320193").catch(() => {});
    expect(agents[0]).toBe(`us-gov-public-data/${pkgVersion} (analyst@agency.test)`);
  });
});

describe("server commit", () => {
  const load = async (value: string) => {
    vi.stubEnv("SERVER_COMMIT", value);
    return (await import("../src/shared/version.js")).SERVER_COMMIT;
  };

  it("is null outside a deployed image", () => {
    expect(SERVER_COMMIT).toBeNull();
  });

  it("reads a commit hash from SERVER_COMMIT", async () => {
    expect(await load("0123456789abcdef0123456789abcdef01234567")).toBe("0123456789abcdef0123456789abcdef01234567");
  });

  // This repository uses SHA-256 object names, so deploy.yml's `git rev-parse HEAD` is 64 characters.
  it("reads a SHA-256 commit id", async () => {
    const sha256 = "4a61fb490394090e703b6687b4b2e36c7bb23897e51ab9c5351cf96b2769a431";
    expect(await load(sha256)).toBe(sha256);
  });

  it.each(["", "main; DROP TABLE", "a".repeat(41), "a".repeat(65), ` ${"a".repeat(40)}`, `${"a".repeat(40)}\n`])(
    "ignores %j",
    async value => {
      expect(await load(value)).toBeNull();
    },
  );
});
