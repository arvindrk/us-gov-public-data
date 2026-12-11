/**
 * The worker pool behind code_mode. Imports the build (`npm test` builds
 * first) because the workers load the compiled worker module.
 */

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import type * as SandboxPool from "../src/server/sandbox-pool.js";
import { SANDBOX_CRASHED_ERROR } from "../src/shared/sandbox.js";

const { runInSandbox }: typeof SandboxPool = await import(pathToFileURL(resolve("dist/server/sandbox-pool.js")).href);

describe("runInSandbox", () => {
  it("runs a script in a worker", async () => {
    const result = await runInSandbox(JSON.stringify({ value: 42 }), "console.log(JSON.parse(DATA).value)");
    expect(result.stdout).toBe("42");
  });

  it("terminates a worker stuck in native code past its deadline, then keeps serving", async () => {
    // JSON.stringify runs to completion without checking the sandbox's interrupt handler.
    const stuck = await runInSandbox("{}", "JSON.stringify(new Array(3e6).fill({ x: 1, y: 'abc' }))", { timeoutMs: 10 });
    expect(stuck.error).toBe("Script did not finish within 10ms and was stopped.");

    const next = await runInSandbox("{}", "console.log('ok')");
    expect(next.stdout).toBe("ok");
  });

  it("keeps serving after scripts that crash the sandbox", async () => {
    for (let i = 0; i < 10; i++) {
      const crashed = await runInSandbox("{}", "JSON.parse('['.repeat(1e5))");
      expect(crashed.error).toBe(SANDBOX_CRASHED_ERROR);
    }
    const next = await runInSandbox("{}", "console.log('ok')");
    expect(next.stdout).toBe("ok");
  });
});
