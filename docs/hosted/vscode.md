---
title: Add U.S. Government Data to VS Code and GitHub Copilot
description: "Install the hosted US Government Public Data MCP server in VS Code for GitHub Copilot agent mode: Congress, Federal Register, FDA and 40+ U.S. government APIs."
---

# Add to VS Code

<a href="https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522us-gov-public-data%2522%252C%2522type%2522%253A%2522http%2522%252C%2522url%2522%253A%2522https%253A%252F%252Fmcp.us-public-data.org%252Fmcp%2522%257D"><img src="https://img.shields.io/badge/VS_Code-Install_MCP_server-0098FF?logo=visualstudiocode&logoColor=white" alt="Install in VS Code" height="28"></a>

Or add it to `.vscode/mcp.json`:

```json
{
  "servers": {
    "us-gov-public-data": { "type": "http", "url": "https://mcp.us-public-data.org/mcp" }
  }
}
```

Open Copilot Chat in **Agent** mode, check that the server's tools are enabled, and ask:

> "Summarize executive orders published in the Federal Register this month."
