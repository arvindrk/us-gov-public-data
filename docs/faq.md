---
title: FAQ
description: "Answers about the free hosted US Government Public Data MCP server: cost, API keys, limits, data freshness, privacy, coverage, the SDK and self-hosting."
---

# FAQ

**What is US Government Public Data?**
An open-source MCP server and TypeScript SDK for 40+ U.S. government data APIs, with a free hosted endpoint at
[`https://mcp.us-public-data.org/mcp`](https://mcp.us-public-data.org/mcp).

**Is it free? Do I need API keys?**
The hosted server is free and needs no keys. Self-hosting uses free agency keys; 20+ APIs need none.

**What are the limits?**
60 tool calls a minute and 2,000 a day per caller on the hosted server; a call over the limit fails with a
message saying when to retry. Connecting and listing tools don't count.
Self-hosting has no limits beyond each agency's.

**How fresh is the data?**
Each call queries the official API live, cached briefly (minutes to a day, depending on the source). Every result
lists its sources.

**Is this an official government service?**
No. It is an independent open-source project that uses official public APIs. It does not modify the data.

**Which clients work?**
Any MCP client with remote server support (Streamable HTTP): [Claude](/hosted/claude-ai),
[Claude Code](/hosted/claude-code), [ChatGPT](/hosted/chatgpt), [Cursor](/hosted/cursor),
[VS Code](/hosted/vscode) and others. Other clients can use `mcp-remote`.

**Why is an API missing on the hosted server?**
APIs that need a key the server doesn't hold aren't offered there. [Self-host](/guide/getting-started) with your
own keys for all of them, or use the [SDK](/guide/sdk-usage).

**What is recorded?**
Tool calls and feedback, to improve the project. See the [privacy notice](/privacy).

**Can I use it without MCP?**
Yes: `npm install us-gov-public-data` gives typed clients for every API. See the [SDK guide](/guide/sdk-usage).

**How do I request data or report a problem?**
Agents can call `submit_feedback`. People can [open an issue](https://github.com/arvindrk/us-gov-public-data/issues/new/choose).
