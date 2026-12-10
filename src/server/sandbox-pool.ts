/**
 * code_mode scripts run in a pool of worker threads, so a slow or runaway
 * script never blocks other callers' requests on the main thread.
 *
 * A script normally stops itself at its deadline (the sandbox's interrupt
 * handler) and its worker is reused. If it is still running a moment later,
 * its worker is terminated and replaced.
 */

import { availableParallelism } from "node:os";
import { Piscina } from "piscina";
import { DEFAULT_TIMEOUT_MS, type SandboxResult } from "../shared/sandbox.js";
import type { SandboxTask } from "./sandbox-worker.js";

/** How long past its deadline a script may run before its worker is terminated. */
const TERMINATE_GRACE_MS = 1_000;

const pool = new Piscina<SandboxTask, SandboxResult>({
  filename: new URL("./sandbox-worker.js", import.meta.url).href,
  minThreads: 1,
  maxThreads: availableParallelism(),
  // Workers need no environment (keep the server's secrets out) and no preloads
  // such as the hosted image's `--import` telemetry setup.
  env: {},
  execArgv: [],
});

/** Run `script` over `data` in a worker (see executeInSandbox for the sandbox's rules). */
export async function runInSandbox(
  data: string,
  script: string,
  { timeoutMs = DEFAULT_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<SandboxResult> {
  try {
    return await pool.run({ data, script, timeoutMs }, { signal: AbortSignal.timeout(timeoutMs + TERMINATE_GRACE_MS) });
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) throw error;
    return {
      stdout: "",
      beforeBytes: Buffer.byteLength(data, "utf-8"),
      afterBytes: 0,
      reductionPct: 0,
      error: `Script did not finish within ${timeoutMs}ms and was stopped.`,
    };
  }
}
