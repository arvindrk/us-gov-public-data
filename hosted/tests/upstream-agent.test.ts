/**
 * Upstream keep-alive for the public deployment (hosted/src/upstream-agent.ts).
 */

import { Agent, getGlobalDispatcher, setGlobalDispatcher } from "undici";
import { afterEach, expect, it } from "vitest";
import { keepUpstreamConnectionsAlive } from "../src/upstream-agent.js";

const original = getGlobalDispatcher();
afterEach(() => setGlobalDispatcher(original));

it("installs a keep-alive Agent as the process's global dispatcher", () => {
  keepUpstreamConnectionsAlive();
  expect(getGlobalDispatcher()).toBeInstanceOf(Agent);
  expect(getGlobalDispatcher()).not.toBe(original);
});
