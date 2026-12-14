---
title: Add U.S. Government Data to Claude Code
description: "One command adds the hosted US Government Public Data MCP server to Claude Code: query Treasury, BLS, SEC EDGAR, USAspending and 40+ U.S. government APIs."
---

# Add to Claude Code

One command adds **[mcp.us-public-data.org](https://mcp.us-public-data.org/mcp)** over Streamable HTTP:

```bash
claude mcp add --transport http us-gov-public-data https://mcp.us-public-data.org/mcp
```

Run `/mcp` in Claude Code to confirm it's connected, then ask:

> "Pull Apple's last four quarterly revenue figures from SEC EDGAR and chart them."

Add `--scope project` to share the server with your team through `.mcp.json`, or `--scope user` to use it in
every project.
