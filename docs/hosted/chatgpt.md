---
title: Use U.S. Government Data in ChatGPT
description: "Connect ChatGPT to the hosted US Government Public Data MCP server: Census, FEC, Congress, CDC and 40+ U.S. government APIs as a custom connector, no keys."
---

# Use U.S. government data in ChatGPT

ChatGPT connects to remote MCP servers as custom connectors (apps).

1. In ChatGPT settings, open **Apps & Connectors** and turn on developer mode if your plan requires it.
2. Create a connector with:
   - **Name:** `US Government Public Data`
   - **URL:** [`https://mcp.us-public-data.org/mcp`](https://mcp.us-public-data.org/mcp)
   - **Authentication:** none
3. Start a chat, enable the connector, and ask:

> "Which candidates for U.S. Senate in Ohio raised the most this cycle, according to the FEC?"

Menu names change between ChatGPT releases; if yours differ, look for "connectors" or "apps" in settings.
