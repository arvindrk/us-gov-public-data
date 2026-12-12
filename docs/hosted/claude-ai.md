---
title: Use U.S. Government Data in Claude
description: "Add the free hosted US Government Public Data MCP server to Claude as a custom connector: FRED, Census, Congress, FDA, CDC and 40+ more APIs in Claude chats."
---

# Use U.S. government data in Claude

Add **[mcp.us-public-data.org](https://mcp.us-public-data.org/mcp)** to Claude (web or desktop) as a custom connector. No API keys needed.

1. In Claude, open **Settings**, then **Connectors**.
2. Choose **Add custom connector**.
3. Name it `US Government Public Data` and paste the URL:
   ```
   https://mcp.us-public-data.org/mcp
   ```
4. Save. Leave authentication empty: the server is open.
5. In a chat, enable the connector from the tools menu, then ask:

> "Compare unemployment and inflation over the last 5 years using FRED, and cite the series."

Custom connectors sync between Claude on the web and Claude Desktop. For Claude Code, see
[Add to Claude Code](/hosted/claude-code).
