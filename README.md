<div align="center">

<img src="https://docs.us-public-data.org/logo.png" width="200" alt="US Public Data MCP logo">

# US Government Public Data MCP Server

**A free hosted MCP server for 40+ U.S. government data APIs at [mcp.us-public-data.org](https://docs.us-public-data.org/guide/getting-started#hosted-server). No install, no keys.**<br>
Also a typed TypeScript SDK, and self-hostable with your own API keys.

[![Add to Cursor](https://img.shields.io/badge/Cursor-Add_MCP_server-000000?logo=cursor&logoColor=white)](https://cursor.com/install-mcp?name=us-gov-public-data&config=eyJ1cmwiOiJodHRwczovL21jcC51cy1wdWJsaWMtZGF0YS5vcmcvbWNwIn0%3D)
[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_MCP_server-0098FF?logo=visualstudiocode&logoColor=white)](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522us-gov-public-data%2522%252C%2522type%2522%253A%2522http%2522%252C%2522url%2522%253A%2522https%253A%252F%252Fmcp.us-public-data.org%252Fmcp%2522%257D)
[![Add to Claude](https://img.shields.io/badge/Claude-Add_custom_connector-D97757?logo=anthropic&logoColor=white)](https://docs.us-public-data.org/guide/getting-started#hosted-server)

[![MCP Registry](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fregistry.modelcontextprotocol.io%2Fv0.1%2Fservers%2Fio.github.arvindrk%252Fus-gov-public-data%2Fversions%2Flatest&query=%24.server.version&label=MCP%20Registry&color=blue)](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.arvindrk/us-gov-public-data)
[![npm version](https://img.shields.io/npm/v/us-gov-public-data)](https://www.npmjs.com/package/us-gov-public-data)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Glama MCP server score](https://glama.ai/mcp/servers/arvindrk/us-gov-public-data/badges/score.svg)](https://glama.ai/mcp/servers/arvindrk/us-gov-public-data)
<a href="https://mcprush.com/to/u-s-government-public-data-mcp?ref=badge"><img height="20" src="https://mcprush.com/badge/u-s-government-public-data-mcp/score.svg" alt="U.S. Government Public Data MCP on mcprush" /></a>
[![MCP Badge](https://lobehub.com/badge/mcp/arvindrk-us-gov-public-data?style=plastic)](https://lobehub.com/mcp/arvindrk-us-gov-public-data)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-arvindrk-us-gov-public-data-178178d8/badge.svg)](https://www.tensorblock.co/mcp/servers/github-arvindrk-us-gov-public-data-178178d8)


[Docs](https://docs.us-public-data.org/) · [Hosted server](https://docs.us-public-data.org/guide/getting-started#hosted-server) · [SDK](https://docs.us-public-data.org/guide/sdk-usage) · [Self-host](https://docs.us-public-data.org/guide/getting-started#mcp-server) · [npm](https://www.npmjs.com/package/us-gov-public-data) · [llms.txt](https://docs.us-public-data.org/llms.txt)

</div>

---

350+ tools for Treasury, FRED, BLS, BEA, Census, Congress, FEC, SEC, FDA, CDC, CMS, NIH, EPA, NOAA, USAspending,
the World Bank and more: economic, fiscal, health, legislative, financial, environmental and procurement data,
cross-referenced automatically.

## Hosted MCP server

Connect any MCP client that supports remote servers (Streamable HTTP) to:

```
https://mcp.us-public-data.org/mcp
```

| Client | Setup |
|---|---|
| Claude (web and desktop) | Settings, then Connectors, then **Add custom connector** with the URL above |
| Claude Code | `claude mcp add --transport http us-gov-public-data https://mcp.us-public-data.org/mcp` |
| Cursor | One click with the button above, or `~/.cursor/mcp.json`: `{ "mcpServers": { "us-gov-public-data": { "url": "https://mcp.us-public-data.org/mcp" } } }` |
| VS Code / Copilot | One click with the button above, or `.vscode/mcp.json`: `{ "servers": { "us-gov-public-data": { "type": "http", "url": "https://mcp.us-public-data.org/mcp" } } }` |
| ChatGPT and others | Add a custom MCP connector with the URL above |

<details>
<summary>Clients without remote server support</summary>

Bridge the hosted server over stdio with [`mcp-remote`](https://www.npmjs.com/package/mcp-remote):

```json
{
  "mcpServers": {
    "us-gov-public-data": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://mcp.us-public-data.org/mcp"]
    }
  }
}
```

</details>

The hosted server at mcp.us-public-data.org is free and rate limited per caller (60 requests a minute, 2,000 a
day). Agents can report missing data or formats with the `submit_feedback` tool. Tool calls are recorded to
improve the project; see the [privacy notice](https://docs.us-public-data.org/privacy).

## Example prompts

> **Economic:** "What's the current state of the U.S. economy? Show me GDP, unemployment, inflation, and interest rates."

> **Health:** "Show me the adverse event profile for Ozempic including clinical trials, FDA reports, and pharma payments to doctors."

> **Legislative:** "What happened with the Inflation Reduction Act? Who sponsored it, how did the vote break down by party?"

> **Follow the money:** "Which banking PACs gave money to members of the Senate Banking Committee, and how did those members vote on banking deregulation?"

> **Cross-reference:** "How has federal spending on healthcare changed over the last 5 years, and what health outcomes has it produced?"

## TypeScript SDK

Every API is also a typed client, with caching, retry and rate limiting built in. No MCP server required.

```bash
npm install us-gov-public-data
```

```typescript
import { getObservations } from "us-gov-public-data/sdk/fred";
import { searchBills } from "us-gov-public-data/sdk/congress";

const gdp = await getObservations("GDP", { sort: "desc", limit: 5 });
```

See the [SDK guide](https://docs.us-public-data.org/guide/sdk-usage) and the [API reference](https://docs.us-public-data.org/api/).

## Self-host with your own keys

Run the server locally (stdio) for every module, higher limits, and your own API keys. Requires Node.js 22 or later.

```bash
npx -y us-gov-public-data
```

VS Code (`.vscode/mcp.json`):

```json
{
  "servers": {
    "us-gov-public-data": {
      "command": "npx",
      "args": ["-y", "us-gov-public-data"],
      "env": { "FRED_API_KEY": "your_key", "DATA_GOV_API_KEY": "your_key" }
    }
  }
}
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "us-gov-public-data": {
      "command": "npx",
      "args": ["-y", "us-gov-public-data"],
      "env": { "FRED_API_KEY": "your_key", "DATA_GOV_API_KEY": "your_key" }
    }
  }
}
```

20+ APIs need no key; the rest use [free keys](https://docs.us-public-data.org/guide/api-keys). You can also run it
over HTTP, in Docker, or as a public server like mcp.us-public-data.org: see
[Getting Started](https://docs.us-public-data.org/guide/getting-started) and [`deploy/`](deploy/).

## Features

- **350+ tools across 40+ APIs**, with built-in routing that guides the model to combine agencies
- **Code mode:** WASM-sandboxed JavaScript trims large responses before they reach the model's context
- **Sources on every result:** `meta.sources` lists the upstream requests behind each answer
- **Selective loading and discovery mode** for clients with tool limits
- **Disk cache, retry and rate limiting** for every upstream API

## Documentation

Everything lives at **[docs.us-public-data.org](https://docs.us-public-data.org/)**:

| | |
|---|---|
| [Hosted server](https://docs.us-public-data.org/guide/getting-started#hosted-server) | Connect Claude, Cursor, VS Code, ChatGPT and others to mcp.us-public-data.org |
| [Data sources](https://docs.us-public-data.org/guide/data-sources) | All 40+ APIs grouped by category |
| [All tools](https://docs.us-public-data.org/guide/tools) | Every tool and its parameters |
| [SDK guide](https://docs.us-public-data.org/guide/sdk-usage) and [API reference](https://docs.us-public-data.org/api/) | The TypeScript SDK |
| [API keys](https://docs.us-public-data.org/guide/api-keys) | Which APIs need keys for self-hosting, and where to get them |
| [Architecture](https://docs.us-public-data.org/guide/architecture) and [Adding modules](https://docs.us-public-data.org/guide/adding-modules) | How it works, and how to add an API |

## Marketplace listings

| Marketplace | Listing |
|---|---|
| Official MCP Registry | [io.github.arvindrk/us-gov-public-data](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.arvindrk/us-gov-public-data) |
| npm | [us-gov-public-data](https://www.npmjs.com/package/us-gov-public-data) |
| Glama | [arvindrk/us-gov-public-data](https://glama.ai/mcp/servers/arvindrk/us-gov-public-data) |
| LobeHub | [arvindrk-us-gov-public-data](https://lobehub.com/mcp/arvindrk-us-gov-public-data) |
| mcprush | [u-s-government-public-data-mcp](https://mcprush.com/to/u-s-government-public-data-mcp?ref=badge) |

## Data sources

| Category | APIs |
|----------|------|
| **Economic** | Treasury, FRED, BLS, BEA, EIA |
| **Legislative** | Congress.gov, Federal Register, GovInfo, Regulations.gov |
| **Financial** | FEC, Senate Lobbying, SEC, FDIC, CFPB |
| **Spending & Procurement** | USAspending, Open Payments, GSA CALC+ |
| **Health & Safety** | CDC, FDA, CMS, ClinicalTrials.gov, NIH, NHTSA, DOL |
| **Environment & Weather** | EPA, EPA AQS, NOAA, NWS, NREL, USGS |
| **Justice** | FBI Crime Data, DOJ News |
| **Education & Research** | NAEP, College Scorecard, USPTO |
| **Demographics** | Census, HUD, FEMA |
| **Other** | BTS, USDA NASS, USDA FoodData, World Bank |

## Disclaimer

All data comes from official U.S. government and international APIs; the server does not generate, modify or
editorialize it. Many of these APIs have large or inconsistently documented schemas, and AI helped parse their
documentation and scaffold tools, so some endpoints may behave unexpectedly. If something is broken,
[open an issue](https://github.com/arvindrk/us-gov-public-data/issues/new/choose) or send a PR.

## Privacy

The hosted server records tool calls and feedback to improve the project; running the package yourself sends
nothing to the maintainer. See the [privacy notice](https://docs.us-public-data.org/privacy).

## License

MIT
