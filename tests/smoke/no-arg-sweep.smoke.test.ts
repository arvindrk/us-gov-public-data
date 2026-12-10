/**
 * Live: every tool that needs no arguments, called with none. A tool's
 * defaults must always make a request its API accepts; this catches upstream
 * changes that break them (renamed fields, retired endpoints, new parameter
 * rules). Tools that answer "give me X or Y" pass: they refuse before calling
 * anything. An unreachable upstream is reported as a warning, not a failure.
 */

import { describe, it, expect } from "vitest";
import { classifyError } from "../../src/server/errors.js";
import { buildToolRegistry } from "../../src/server/tool-registry.js";
import { trackSources } from "../../src/shared/request-context.js";
import { authEnvVars, requiresKey, type ApiModule } from "../../src/shared/types.js";
import { moduleDirs } from "../helpers.js";
import { isConfigured } from "./helpers.js";

/** Broken by upstream changes, each fixed by its own change, which removes it here. */
const KNOWN_BROKEN = new Set([
  "cdc_weekly_deaths", "cfpb_state_complaints", "dol_ui_claims_national", "dol_ui_claims_state",
  "fema_public_assistance", "open_payments_top", "open_payments_top_doctors", "usda_ag_query",
]);

const modules = await Promise.all(moduleDirs.map(async dir => (await import(`../../src/apis/${dir}/index.ts`)).default as ApiModule));

for (const mod of modules) {
  const registry = buildToolRegistry([mod]);
  const missing = requiresKey(mod) ? authEnvVars(mod.auth).filter(k => !isConfigured(k)) : [];
  const noArgTools: string[] = [];
  for (const name of registry.names()) if ((await registry.validate(name, {})).ok) noArgTools.push(name);
  if (!noArgTools.length) continue;

  describe(`${mod.name} with no arguments (live)`, () => {
    for (const name of noArgTools) {
      if (KNOWN_BROKEN.has(name)) {
        it.skip(`${name} [KNOWN BROKEN]`);
      } else if (missing.length) {
        it.skip(`${name} [SKIPPED: needs ${missing.join(", ")}]`);
      } else {
        it(name, async () => {
          const { result: call, sources } = await trackSources(() => registry.invoke(name, {}));
          if (call.ok) return;
          const kind = call.kind === "execution_error" ? classifyError(call.error, sources) : call.kind;
          if (kind === "invalid_args") return;
          if (kind === "upstream_unavailable") {
            console.warn(`${name}: upstream unavailable: ${call.message}`);
            return;
          }
          expect.fail(`${name} failed (${kind}): ${call.message}`);
        }, 90_000);
      }
    }
  });
}
