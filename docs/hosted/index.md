---
title: Hosted MCP Server for U.S. Government Data
description: "Connect any MCP client to the free hosted server at mcp.us-public-data.org: 350+ tools over 40+ U.S. government data APIs, no install and no API keys."
---

# Hosted MCP server

**[mcp.us-public-data.org](https://mcp.us-public-data.org/mcp)** is a free, hosted MCP server for 40+ U.S. government data APIs: Treasury, FRED, BLS,
BEA, Census, Congress, FEC, SEC, FDA, CDC, CMS, NIH, EPA, NOAA, USAspending and more. No install, no API keys.

```
https://mcp.us-public-data.org/mcp
```

## Connect your client

| Client | Guide |
|---|---|
| Claude (web and desktop) | [Use U.S. government data in Claude](/hosted/claude-ai) |
| Claude Code | [Add to Claude Code](/hosted/claude-code) |
| ChatGPT | [Use U.S. government data in ChatGPT](/hosted/chatgpt) |
| Cursor | [Add to Cursor](/hosted/cursor) |
| VS Code / GitHub Copilot | [Add to VS Code](/hosted/vscode) |
| Anything else | Any client that supports remote MCP servers (Streamable HTTP) takes the URL above. Clients without remote support can bridge it with `npx -y mcp-remote https://mcp.us-public-data.org/mcp`. |

## What to expect

- **Free, with per-caller limits:** 60 tool calls a minute and 2,000 a day. A call over the limit fails with a
  message saying when to retry. `code_mode` scripts stop after 2 seconds, 10 a minute.
- **Live data:** every answer comes from the official API, cached briefly (minutes to a day, by source), and
  lists its sources in `meta.sources`.
- **Coverage:** APIs that need a key the server doesn't hold aren't offered. For every API and higher limits,
  [self-host](/guide/getting-started) with your own keys.
- **Feedback:** agents can call `submit_feedback` when data or a format is missing.
- **Privacy:** tool calls are recorded to improve the project; see the [privacy notice](/privacy).

## Listings

Listed in the [official MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.arvindrk/us-gov-public-data)
and on Glama as a [hosted connector](https://glama.ai/mcp/connectors/io.github.arvindrk/us-gov-public-data)
and an [open-source server](https://glama.ai/mcp/servers/arvindrk/us-gov-public-data), where you can browse the tools
and try them in the browser.

See the [FAQ](/faq), [use cases](/use-cases), or [how it compares](/compare).
