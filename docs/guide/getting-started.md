---
description: "Connect to the hosted US Government Public Data MCP server, or install it or the TypeScript SDK yourself: Claude, VS Code, Cursor and free API keys for 40+ federal data APIs."
---

# Getting Started

## Features

- **300+ tools** across 40+ government APIs: economic, health, legislative, financial, environmental, and more
- **Cross-referencing**: built-in instructions guide the LLM to combine data from multiple agencies
- **[Code mode](/guide/code-mode)**: WASM-sandboxed JavaScript execution reduces context usage by 98-100% for large responses
- **Selective loading**: load only the modules you need: `--modules fred,treasury,congress`
- **Dual transport**: stdio for desktop clients, HTTP Stream for web/remote
- **TypeScript SDK**: every API is importable as a standalone typed client, no MCP required
- **Disk-backed caching**: responses cached to disk, survives restarts
- **Rate limiting + retry**: token-bucket rate limiter with exponential backoff

## Hosted Server

No install and no API keys: point any MCP client that supports remote servers (Streamable HTTP) at

```
https://mcp.us-public-data.org/mcp
```

| Client | How |
|---|---|
| Claude (web and desktop) | Settings, then Connectors, then **Add custom connector** with the URL above |
| Claude Code | `claude mcp add --transport http us-gov-public-data https://mcp.us-public-data.org/mcp` |
| VS Code / Copilot | In `.vscode/mcp.json`: `{ "servers": { "us-gov-public-data": { "type": "http", "url": "https://mcp.us-public-data.org/mcp" } } }` |
| Cursor | In `~/.cursor/mcp.json`: `{ "mcpServers": { "us-gov-public-data": { "url": "https://mcp.us-public-data.org/mcp" } } }` |
| ChatGPT and others | Add a custom MCP connector with the URL above |

What to expect:

- **Limits:** 60 requests a minute and 2,000 a day per caller. Over the limit, requests get `429` with
  `Retry-After`. `code_mode` scripts stop after 2 seconds, and each caller gets 10 a minute.
- **Coverage:** modules that need an API key the server doesn't hold aren't offered, and `clear_cache` isn't
  available. Run the server yourself (below) for the full set.
- **Feedback:** agents can call `submit_feedback` when the data or format they need isn't available. People can
  [open an issue](https://github.com/arvindrk/us-gov-public-data/issues/new/choose).
- **Privacy:** tool calls are recorded to improve the project. See the [privacy notice](/privacy).

## MCP Server

### Quick Start

Requires Node.js 22 or later.

```bash
npx us-gov-public-data
```

That's it — the server starts on stdio and works with any MCP client.

### VS Code / Copilot

Add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "us-gov-public-data": {
      "command": "npx",
      "args": ["-y", "us-gov-public-data"],
      "env": {
        "FRED_API_KEY": "your_key_here",
        "DATA_GOV_API_KEY": "your_key_here"
      }
    }
  }
}
```

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "us-gov-public-data": {
      "command": "npx",
      "args": ["-y", "us-gov-public-data"],
      "env": {
        "FRED_API_KEY": "your_key_here"
      }
    }
  }
}
```

### HTTP Stream

For web apps or remote access:

```bash
node dist/server.js --transport httpStream --port 8080
```

Endpoint: `http://localhost:8080/mcp`. By default the server only listens on `127.0.0.1`.

To accept connections from other machines, set a token (at least 16 characters). Clients then send
`Authorization: Bearer <token>`:

```bash
export MCP_AUTH_TOKEN=$(openssl rand -hex 32)
MCP_HOST=0.0.0.0 node dist/server.js --transport httpStream --port 8080
```

Without `MCP_AUTH_TOKEN`, the server refuses to listen on a non-loopback address, since anyone who can reach
the port could use it and your API keys. If a reverse proxy in front of the server already authenticates
requests, set `MCP_ALLOW_INSECURE_HTTP=1` instead. `/health` stays open for health checks.

To run an open, public server, set `MCP_PUBLIC=1` (and no token). Callers are anonymous and limited per IP:
60 requests a minute and 2,000 a day by default (`MCP_RATE_LIMIT_PER_MINUTE`, `MCP_RATE_LIMIT_PER_DAY`), and
over the limit they get `429` with `Retry-After`. `clear_cache` isn't offered, so callers can't empty the
shared cache. Modules whose required key isn't set are left out, and the API reference doesn't list which keys
the server holds. `code_mode` scripts stop after 2 seconds, and each caller gets 10 a minute and 300 a day.
API keys are removed from upstream error messages before they reach callers. Public mode reads the caller's IP and location from Cloudflare's headers, so serve it only
through a Cloudflare Tunnel, with no ports open to the internet. A ready-made setup, with releases deployed
from GitHub Actions, is in [`deploy/`](https://github.com/arvindrk/us-gov-public-data/tree/main/deploy).

With `DATABASE_URL` set as well, a public server records every tool call in Postgres: the tool and its
arguments, the outcome and timing, upstream requests and cache hits, the caller's IP and location, and the MCP
client. Create the table with `npm run db:migrate`. Records are written in batches and never slow down or fail
a tool call (a server open to others should publish a privacy notice, like
[this project's](/privacy)). It also offers `submit_feedback`, which lets agents report data the tools don't cover, formats
that don't fit, or broken tools; submissions go to a `feedback` table (3 a minute and 20 a day per caller).
Outside public mode `DATABASE_URL` is ignored.

The server speaks plain HTTP. For HTTPS, put it behind a reverse proxy (Caddy, nginx, a cloud load balancer)
that terminates TLS and forwards to the server.

### Docker

```bash
docker build -t us-gov-public-data .
TOKEN=$(openssl rand -hex 32) && echo "$TOKEN"
docker run -d -p 8080:8080 -e MCP_AUTH_TOKEN="$TOKEN" -e FRED_API_KEY=your_key \
  -v us-gov-cache:/home/node/.cache us-gov-public-data
```

The image serves HTTP Stream on `0.0.0.0:8080`, so it needs `MCP_AUTH_TOKEN`. It runs as the unprivileged
`node` user and has a `HEALTHCHECK` on `/health`. The named volume keeps the response cache when the container
is replaced (a redeploy or an image upgrade); without it, the cache starts empty each time.

### Selective Module Loading

Load only the modules you need — reduces startup time and context window usage:

```bash
# CLI flag
node dist/server.js --modules fred,treasury,congress

# Environment variable
MODULES=fred,bls,treasury node dist/server.js

# Every module in one or more domains (unioned with --modules)
node dist/server.js --domains economy,health
DOMAINS=economy node dist/server.js

# Skip modules whose required API key isn't set (optional-key modules stay)
node dist/server.js --hide-unconfigured
HIDE_UNCONFIGURED=1 node dist/server.js

# Combine with HTTP
node dist/server.js --modules fred,treasury --transport httpStream --port 8080
```

Unknown module or domain names stop the server with the list of valid names, so a typo can't silently load a
different set of tools. Prompts only mention tools that are loaded.

### Discovery Mode

With every module loaded, the tool list a client reads at startup is about 350 tools and 87K tokens of
schemas. Discovery mode lists four tools instead (about 1K tokens):

```bash
node dist/server.js --tool-mode discovery
# or
TOOL_MODE=discovery npx us-gov-public-data
```

- `find_tools` searches the data tools by keyword and returns their names, descriptions and input schemas.
- `call_tool({ name, arguments })` runs one, with the same validation and defaults as a direct call.
- `code_mode` and `clear_cache` work as usual.

It suits clients that struggle with long tool lists; with a few modules loaded, the default full mode is simpler.

### Response Size

Tool results over 150 KB are shortened before they reach the client, so one call can't flood the model's context:
the largest arrays (table rows, list items) are cut to what fits, then long strings are clipped. The result stays
valid JSON and carries a `truncatedToFit` note saying what was cut. `code_mode` still processes the full result.
Set `MAX_RESPONSE_BYTES` to change the limit, or `0` to turn it off.

### Sources

Every tool result lists the upstream requests behind it in `meta.sources`: the URL (API keys are never included),
when the data was fetched, and `cached: true` when it came from the local cache. Composite tools list up to 10.

With all 42 modules, the server sends about 16K tokens of instructions to the LLM. With 3 modules, this drops to about 2K. Use selective loading when you only need a few data sources and want to minimize context overhead.

To see all available module names without starting the server:

```bash
npx us-gov-public-data --list-modules
# or shorter:
npx us-gov-public-data --list
```

Modules are grouped by domain, with tool count and env var name for modules that require an API key:

```
Economy
  bea                Bureau of Economic Analysis                   13 tools  [BEA_API_KEY]  https://apps.bea.gov/API/signup/
  bls                Bureau of Labor Statistics                    4 tools   [BLS_API_KEY (optional)]  https://www.bls.gov/developers/home.htm
  fred               FRED (Federal Reserve Economic Data)          5 tools   [FRED_API_KEY]  https://fredaccount.stlouisfed.org/apikeys
  ...

Health
  cdc                CDC Health Data                               13 tools
  cms                CMS                                           4 tools
  ...

42 modules total.
```

For scripting or tooling, add `--json` to get structured output:

```bash
npx us-gov-public-data --list-modules --json
```

```json
[
  {
    "name": "bea",
    "displayName": "Bureau of Economic Analysis",
    "toolCount": 13,
    "requiresApiKey": true,
    "envVars": ["BEA_API_KEY"],
    "signupUrl": "https://apps.bea.gov/API/signup/",
    "domains": ["economy", "international"]
  },
  ...
]
```

See full descriptions in the [Data Sources](/guide/data-sources) page.

---

## TypeScript SDK

Use the APIs directly in your code — no MCP server required.

### Install

```bash
npm install us-gov-public-data
```

### Usage

```typescript
// Import individual modules
import { getObservations } from "us-gov-public-data/sdk/fred";
import { searchBills } from "us-gov-public-data/sdk/congress";
import { getLeadingCausesOfDeath } from "us-gov-public-data/sdk/cdc";

// Or import everything
import * as sdk from "us-gov-public-data/sdk";
const gdp = await sdk.fred.getObservations("GDP", { sort: "desc", limit: 5 });
```

All functions include disk-backed caching, retry with exponential backoff, and rate limiting — no extra setup.

See the [SDK Usage Examples](/guide/sdk-usage) for more, or browse the [API Reference](/api/) for every function and type.

---

## Next Steps

- **[API Keys](/guide/api-keys)** — Which APIs need keys and where to get them
- **[Data Sources](/guide/data-sources)** — All 40+ APIs at a glance
- **[Examples](/guide/sdk-usage)** — Code examples, MCP prompts, and analysis showcases
