---
title: Add U.S. Government Data to Cursor
description: "One-click install of the hosted US Government Public Data MCP server in Cursor: FRED, Census, EIA, NOAA and 40+ U.S. government APIs for coding agents."
---

# Add to Cursor

<a href="https://cursor.com/install-mcp?name=us-gov-public-data&config=eyJ1cmwiOiJodHRwczovL21jcC51cy1wdWJsaWMtZGF0YS5vcmcvbWNwIn0%3D"><img src="https://cursor.com/deeplink/mcp-install-dark.svg" alt="Add to Cursor" height="32"></a>

Or add it to `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "us-gov-public-data": { "url": "https://mcp.us-public-data.org/mcp" }
  }
}
```

Check **Settings**, then **MCP**, for a green status, then ask the agent:

> "Fetch monthly U.S. retail gasoline prices from EIA for the last two years and write them to a CSV."
