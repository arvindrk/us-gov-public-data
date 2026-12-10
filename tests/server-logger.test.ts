/**
 * Server logger: JSON lines on stderr; FastMCP's console-style calls map onto it.
 * That nothing reaches stdout is covered end to end in e2e/stdout.test.ts.
 */

import { describe, it, expect } from "vitest";
import { createLogger, fastMCPLogger } from "../src/server/logger.js";

function capture(env: Record<string, string | undefined> = {}) {
  const lines: Record<string, unknown>[] = [];
  const logger = createLogger(env, { write: line => { lines.push(JSON.parse(line)); } });
  return { logger, lines };
}

describe("createLogger", () => {
  it("writes one JSON object per line with a level label, an ISO time and no pid or hostname", () => {
    const { logger, lines } = capture();
    logger.warn({ api: "FRED" }, "retrying");
    expect(lines).toEqual([{ level: "warn", time: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), api: "FRED", msg: "retrying" }]);
  });

  it("drops debug output unless DEBUG or DEBUG_MCP is set", () => {
    const quiet = capture();
    quiet.logger.debug("quiet");
    expect(quiet.lines).toEqual([]);

    for (const env of [{ DEBUG: "1" }, { DEBUG_MCP: "1" }]) {
      const loud = capture(env);
      loud.logger.debug("loud");
      expect(loud.lines).toMatchObject([{ level: "debug", msg: "loud" }]);
    }
  });
});

describe("fastMCPLogger", () => {
  it("maps every FastMCP level, joining arguments like console does", () => {
    const { logger, lines } = capture({ DEBUG_MCP: "1" });
    const fastmcp = fastMCPLogger(logger);

    fastmcp.debug("[FastMCP debug] listRoots method not supported by client");
    fastmcp.info("[FastMCP info]", "server ping failed");
    fastmcp.log("log", 2);
    fastmcp.warn("warn");
    fastmcp.error("error");

    expect(lines.map(l => [l.level, l.msg])).toEqual([
      ["debug", "[FastMCP debug] listRoots method not supported by client"],
      ["info", "[FastMCP info] server ping failed"],
      ["info", "log 2"],
      ["warn", "warn"],
      ["error", "error"],
    ]);
  });

  it("keeps an Error argument's message and stack in err", () => {
    const { logger, lines } = capture();
    fastMCPLogger(logger).error("[FastMCP error] session setup failed", new Error("boom"));
    expect(lines).toMatchObject([{
      level: "error",
      msg: "[FastMCP error] session setup failed",
      err: { type: "Error", message: "boom", stack: expect.stringContaining("boom") },
    }]);
  });

  it("suppresses the harmless client-capabilities warning only", () => {
    const { logger, lines } = capture();
    const fastmcp = fastMCPLogger(logger);
    fastmcp.warn("[FastMCP warning] could not infer client capabilities after 10 attempts.");
    expect(lines).toEqual([]);
    fastmcp.warn("something else");
    expect(lines).toMatchObject([{ msg: "something else" }]);
  });
});
