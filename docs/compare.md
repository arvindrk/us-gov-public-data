---
title: How It Compares
description: "US Government Public Data compared with single-agency MCP servers and calling government APIs directly: coverage, API keys, setup, cross-agency routing and sources."
---

<script setup>
import ComparisonTable from "@/components/ComparisonTable.vue";

const columns = ["US Government Public Data", "Single-agency MCP servers", "Calling the APIs directly"];
const good = text => ({ text, rating: "good" });
const partial = text => ({ text, rating: "partial" });
const poor = text => ({ text, rating: "poor" });

const rows = [
  {
    feature: "Coverage",
    cells: [good("40+ agencies, 350+ tools, one server"), partial("One agency each"), poor("One integration per API")],
  },
  {
    feature: "Setup",
    cells: [
      good("Hosted URL, nothing to install"),
      poor("Install and configure each server"),
      poor("Write and maintain client code"),
    ],
  },
  {
    feature: "API keys",
    cells: [good("None for the hosted server"), poor("Usually one per server"), poor("One per API")],
  },
  {
    feature: "Cross-agency questions",
    cells: [
      good("Built-in routing combines agencies (e.g. FEC + lobbying + votes)"),
      poor("Manual, across servers"),
      poor("Manual"),
    ],
  },
  {
    feature: "Sources",
    cells: [good("Every result lists its upstream requests"), partial("Varies"), poor("Yours to track")],
  },
  {
    feature: "Large results",
    cells: [good("Sized to fit; code_mode filters in a sandbox"), partial("Varies"), poor("Yours to handle")],
  },
  {
    feature: "Without MCP",
    cells: [good("Typed TypeScript SDK"), poor("Rarely"), partial("Not applicable")],
  },
];
</script>

# How it compares

<ComparisonTable :columns="columns" :rows="rows" />

**When something else fits better:** a single-agency server, if it covers endpoints this project doesn't; or the
APIs directly, if you need bulk downloads rather than questions answered.
