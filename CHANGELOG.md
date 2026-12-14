# Changelog

Release notes for each version are on the [GitHub releases page](https://github.com/arvindrk/us-gov-public-data/releases).
This file lists what upgrading requires.

## Unreleased

- **Public mode rate limits** now count tool calls, not HTTP requests. `MCP_RATE_LIMIT_PER_MINUTE` and
  `MCP_RATE_LIMIT_PER_DAY` (60 and 2,000 by default) apply to tool calls, and a call over the limit fails with
  a `rate_limited` tool error instead of HTTP `429`. HTTP requests get only a flood guard (600 a minute per IP,
  no daily cap), so session setup and stream reconnects can no longer use up a caller's day.
- **Tracing:** the SDK and server record OpenTelemetry spans for each tool call and its stages (cache, rate
  limit wait, `meta.sources`, size budget, code mode) through `@opentelemetry/api`, a new dependency. They are
  no-ops unless your application registers an OpenTelemetry SDK; when it does, they join its traces.
- **Server logs** are JSON lines on stderr (pino), one object per line with `level`, `time` and `msg`, in
  every transport. Anything that parsed the old plain-text stderr lines needs updating. Usage errors that stop
  the server (an unknown `--tool-mode`, bad `--modules`, unsafe HTTP settings) stay plain text. stdout is unchanged.
- **Usage logging:** run `npm run db:migrate` before deploying. Migration `003_error_kind` adds `error_kind`,
  `result_type` and `result_summary` to `tool_calls` and lets `tool_name` be empty (rate-limited requests).
- **Upstream response storage (public deployment only).** With a bucket configured, the hosted server stores
  every upstream response body in S3-compatible storage, and usage rows' `sources` gain `responseKey` and
  `responseBytes`. No database migration. See `deploy/README.md`.
- **Upstream connections** on the public deployment stay open for reuse for 60s instead of Node's 4s
  default. The SDK and the self-run server still use global `fetch`, so a proxy, mock or custom-CA
  dispatcher your application installs applies to every upstream request.
- **BEA:** `LAST5` and `LAST10` now work on every BEA tool, and malformed years and MNE values are refused
  before the request is sent.
- **SDK:** upstream failures throw `UpstreamError` (with the HTTP `status`, exported from
  `us-gov-public-data/client`), including invalid JSON, which used to be a `SyntaxError`. A deterministic rejection is remembered for 5 minutes instead of being resent.

- **SDK rate limits:** a request that the per-API rate limit can't serve before its deadline (45s by default)
  now fails at once with `RateLimitedError` (an `UpstreamError`, exported from `us-gov-public-data/client`)
  instead of waiting past the deadline. A retry is sent only if the rate limit has a token free, so after an
  upstream outage the API is back to normal speed in seconds rather than minutes. The server logs these
  calls with `error_kind` `rate_limited`.

- **Code mode** scripts run in a pool of worker threads (`piscina`, a new dependency), so a long script no
  longer blocks the server's other requests. The server starts one worker at launch and adds more, up to one
  per CPU, while scripts run.

## 0.0.4

Nothing changes for stdio, local HTTP or bearer-token setups. New and changed:

- **Public mode (optional).** `MCP_PUBLIC=1` serves anonymous HTTP callers behind a Cloudflare Tunnel, with
  per-caller limits (`MCP_RATE_LIMIT_PER_MINUTE`, default 60; `MCP_RATE_LIMIT_PER_DAY`, default 2000). It
  refuses `MCP_AUTH_TOKEN`, leaves out modules whose required key isn't set, hides key status from the API
  reference, and doesn't offer `clear_cache`. See [Getting Started](https://docs.us-public-data.org/guide/getting-started).
- **Usage logging and feedback (public mode only).** With `DATABASE_URL` set, every tool call is recorded in
  Postgres and the `submit_feedback` tool is offered. Run `npm run db:migrate` first. `DATABASE_URL` is ignored
  outside public mode.
- **API keys are removed from error messages** returned by upstream APIs, in every mode.
- **Docker:** mount a volume at `/home/node/.cache` to keep the response cache across container replacements.
  The image also carries the database migrations (`scripts/db-migrate.mjs`).
- **Versions** are now plain SemVer (`0.0.x`).
