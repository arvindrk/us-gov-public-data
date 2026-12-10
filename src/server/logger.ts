/**
 * The server's logger: JSON lines on stderr.
 *
 * With the stdio transport, stdout carries JSON-RPC frames only, so nothing
 * here may write to stdout. Writes are synchronous: log volume is low, and a
 * line written just before process.exit() (startup errors, shutdown) is not
 * lost. Debug output is dropped unless DEBUG or DEBUG_MCP is set.
 */

import { format } from "node:util";
import { pino, type DestinationStream, type Logger } from "pino";

export function createLogger(
  env: Record<string, string | undefined> = process.env,
  destination: DestinationStream = pino.destination({ dest: 2, sync: true }),
): Logger {
  return pino({
    level: env.DEBUG || env.DEBUG_MCP ? "debug" : "info",
    base: null,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: label => ({ level: label }) },
  }, destination);
}

export const log = createLogger();

type LogFn = (...args: unknown[]) => void;

/** The logger FastMCP takes, with console-style arguments. */
export interface FastMCPLogger {
  debug: LogFn;
  error: LogFn;
  info: LogFn;
  log: LogFn;
  warn: LogFn;
}

/** FastMCP warnings that are expected and harmless for stdio clients. */
const SUPPRESSED_WARNINGS = [
  // Some MCP clients (including some VS Code builds) don't report capabilities
  // during init; FastMCP warns after a short retry loop.
  "[FastMCP warning] could not infer client capabilities",
];

/** FastMCP passes a message and sometimes an Error: the Error goes in `err`, stack included. */
function forward(logger: Logger, level: "debug" | "info" | "warn" | "error"): LogFn {
  return (...args) => {
    const err = args.find(a => a instanceof Error);
    const message = format(...args.filter(a => a !== err));
    if (err) logger[level]({ err }, message);
    else logger[level](message);
  };
}

export function fastMCPLogger(logger: Logger = log): FastMCPLogger {
  const warn = forward(logger, "warn");
  return {
    debug: forward(logger, "debug"),
    error: forward(logger, "error"),
    info: forward(logger, "info"),
    log: forward(logger, "info"),
    warn: (...args) => {
      const suppressed = args.some(
        a => typeof a === "string" && SUPPRESSED_WARNINGS.some(w => a.includes(w)),
      );
      if (!suppressed) warn(...args);
    },
  };
}
