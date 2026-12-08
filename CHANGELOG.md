# Changelog

Release notes for each version are on the [GitHub releases page](https://github.com/arvindrk/us-gov-public-data/releases).
This file lists what upgrading requires.

## Unreleased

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
