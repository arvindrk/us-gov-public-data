---
title: How It Compares
description: "US Government Public Data compared with single-agency MCP servers and calling government APIs directly: coverage, API keys, setup, cross-agency routing and sources."
---

# How it compares

| | US Government Public Data | Single-agency MCP servers | Calling the APIs directly |
|---|---|---|---|
| **Coverage** | 40+ agencies, 350+ tools, one server | One agency each | One integration per API |
| **Setup** | Hosted URL, nothing to install | Install and configure each server | Write and maintain client code |
| **API keys** | None for the hosted server | Usually one per server | One per API |
| **Cross-agency questions** | Built-in routing combines agencies (e.g. FEC + lobbying + votes) | Manual, across servers | Manual |
| **Sources** | Every result lists its upstream requests | Varies | Yours to track |
| **Large results** | Sized to fit; `code_mode` filters in a sandbox | Varies | Yours to handle |
| **Without MCP** | Typed TypeScript SDK | Rarely | N/A |

**When something else fits better:** a single-agency server, if it covers endpoints this project doesn't; or the
APIs directly, if you need bulk downloads rather than questions answered.
