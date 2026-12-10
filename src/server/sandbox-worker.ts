/**
 * Worker-thread entry for code_mode scripts (see sandbox-pool.ts). The QuickJS
 * WASM module loads when the worker starts, not on its first script.
 */

import { executeInSandbox, type SandboxResult } from "../shared/sandbox.js";

export interface SandboxTask {
  data: string;
  script: string;
  timeoutMs: number;
}

const run = (task: SandboxTask): Promise<SandboxResult> =>
  executeInSandbox(task.data, task.script, { timeoutMs: task.timeoutMs });

export default executeInSandbox("null", "").then(() => run);
