import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitepress";
import { withMermaid } from "vitepress-plugin-mermaid";
import typedocSidebar from "../api/typedoc-sidebar.json";
import { toolsSidebar, dsSidebar } from "../generated-sidebar.json";
import { buildEnd, jsonLd, SITE_DESCRIPTION, SITE_NAME, SITE_URL, transformPageData } from "./seo";

/** The one sidebar every page shares, so navigation never changes shape between sections. */
const siteSidebar = [
  {
    text: "Hosted Server",
    items: [
      { text: "Overview", link: "/hosted/" },
      { text: "Claude", link: "/hosted/claude-ai" },
      { text: "Claude Code", link: "/hosted/claude-code" },
      { text: "ChatGPT", link: "/hosted/chatgpt" },
      { text: "Cursor", link: "/hosted/cursor" },
      { text: "VS Code", link: "/hosted/vscode" },
    ],
  },
  {
    text: "About",
    items: [
      { text: "Use cases", link: "/use-cases" },
      { text: "How it compares", link: "/compare" },
      { text: "FAQ", link: "/faq" },
      { text: "Privacy", link: "/privacy" },
    ],
  },
  {
    text: "Self-host",
    items: [
      { text: "Quick Start", link: "/guide/getting-started" },
      { text: "API Keys", link: "/guide/api-keys" },
      {
        text: "Data Sources",
        link: "/guide/data-sources",
        collapsed: true,
        items: dsSidebar,
      },
      {
        text: "All Tools",
        link: "/guide/tools",
        collapsed: true,
        items: toolsSidebar,
      },
    ],
  },
  {
    text: "Examples",
    items: [
      { text: "MCP Usage", link: "/guide/mcp-usage" },
      { text: "SDK Usage", link: "/guide/sdk-usage" },
      { text: "Code Mode", link: "/guide/code-mode" },
    ],
  },
  {
    text: "Showcases",
    collapsed: true,
    items: [
      { text: "Worst-Case Impact", link: "/guide/worst-case-analysis" },
      { text: "Best-Case Impact", link: "/guide/best-case-analysis" },
      { text: "Presidential Scorecard", link: "/guide/presidential-economic-scorecard" },
      { text: "Deficit Reduction", link: "/guide/deficit-reduction-comparison" },
    ],
  },
  {
    text: "Developer Guide",
    items: [
      { text: "Architecture", link: "/guide/architecture" },
      { text: "Adding Modules", link: "/guide/adding-modules" },
    ],
  },
];

/** TypeDoc's sidebar with its top-level groups (the namespace list) opened. */
const apiSidebar = typedocSidebar.map(group => ({ ...group, collapsed: false }));

export default withMermaid(defineConfig({
  title: SITE_NAME,
  description: SITE_DESCRIPTION,
  lang: "en-US",
  base: "/",
  lastUpdated: true,
  sitemap: { hostname: SITE_URL },
  transformPageData,
  buildEnd,

  head: [
    ["link", { rel: "icon", href: "/favicon.ico", sizes: "48x48" }],
    ["link", { rel: "icon", type: "image/png", href: "/favicon-96x96.png", sizes: "96x96" }],
    ["link", { rel: "icon", type: "image/png", href: "/icon-192.png", sizes: "192x192" }],
    ["link", { rel: "apple-touch-icon", href: "/apple-touch-icon.png" }],
    ["script", { type: "application/ld+json" }, jsonLd],
    [
      "meta",
      {
        name: "keywords",
        content:
          "MCP, government data, TypeScript SDK, FRED, Treasury, Congress, CDC, FDA",
      },
    ],
  ],

  cleanUrls: true,

  // Show h2 + h3 in the "On this page" outline
  markdown: {
    headers: { level: [2, 3] },
  },

  vite: {
    plugins: [tailwindcss()],
    // mermaid imports these CommonJS modules, which the dev server cannot serve unbundled.
    optimizeDeps: { include: ["fastdom", "fastdom/extensions/fastdom-promised.js"] },
    resolve: {
      alias: [
        { find: "@", replacement: fileURLToPath(new URL("./theme", import.meta.url)) },
        // Swap in the animated wrapper wherever the default theme loads its search dialog.
        {
          find: /^\.\/VPLocalSearchBox\.vue$/,
          replacement: fileURLToPath(new URL("./theme/components/SearchBox.vue", import.meta.url)),
        },
      ],
    },
  },

  themeConfig: {
    outline: [2, 3],
    logo: undefined,
    siteTitle: "US Gov Public Data MCP",

    nav: [
      { text: "Hosted Server", link: "/hosted/" },
      { text: "SDK", link: "/guide/sdk-usage" },
      { text: "Self-host", link: "/guide/getting-started" },
      { text: "Data Sources", link: "/guide/data-sources" },
      { text: "API Reference", link: "/api/" },
      {
        text: "More",
        items: [
          { text: "Use cases", link: "/use-cases" },
          { text: "How it compares", link: "/compare" },
          { text: "FAQ", link: "/faq" },
          {
            text: "npm",
            link: "https://www.npmjs.com/package/us-gov-public-data",
          },
          {
            text: "GitHub",
            link: "https://github.com/arvindrk/us-gov-public-data",
          },
        ],
      },
    ],

    sidebar: {
      "/": siteSidebar,
      "/api/": [
        {
          text: "SDK API Reference",
          items: [{ text: "Overview", link: "/api/" }],
        },
        ...apiSidebar,
        ...siteSidebar,
      ],
    },

    socialLinks: [
      {
        icon: "github",
        link: "https://github.com/arvindrk/us-gov-public-data",
      },
      {
        icon: "npm",
        link: "https://www.npmjs.com/package/us-gov-public-data",
      },
    ],

    search: {
      provider: "local",
    },

    editLink: {
      pattern:
        "https://github.com/arvindrk/us-gov-public-data/edit/main/docs/:path",
    },

    footer: {
      message: 'Hosted MCP server: <a href="/hosted/">mcp.us-public-data.org</a> · <a href="/privacy">Privacy</a> · MIT License',
      copyright: "Data sourced from official U.S. government APIs.",
    },
  },
}));
