/**
 * Latency baseline: p50/p95 per request stage, from OpenTelemetry traces.
 *
 * Starts the built server with tracing on and an empty response cache, makes
 * a fixed set of tool calls (each scenario cold, then the same calls warm),
 * reads this run's spans back from Jaeger and prints a markdown table.
 * Compare runs before and after a performance change.
 *
 *   docker run -d --name jaeger -p 127.0.0.1:16686:16686 -p 127.0.0.1:4318:4318 jaegertracing/jaeger:2.23.0
 *   npm run build && npm run build -w hosted
 *   npm run trace:baseline            # RUNS=10 calls per scenario and cache state
 *
 * Calls reach the real upstream APIs, so numbers vary with their latency.
 */

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const RUNS = Number(process.env.RUNS ?? 10);
const PORT = Number(process.env.BASELINE_PORT ?? 8791);
const JAEGER = process.env.JAEGER_URL ?? "http://127.0.0.1:16686";
const OTLP = process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? "http://127.0.0.1:4318";
const SERVICE = `us-gov-public-data-baseline-${Date.now()}`;

const CONDITIONS = ["asthma", "diabetes", "glaucoma", "migraine", "psoriasis", "anemia", "gout", "lupus", "malaria", "sepsis"];

/** Each scenario's arguments for run i (and an optional pause before each cold call); distinct per run so every first call misses the cache. */
const SCENARIOS = [
  { label: "single request", tool: "usgs_earthquake_count", args: i => ({ minmagnitude: 4 + i / 10 }) },
  { label: "NIH fan-out (6 serial requests, 1/s limit)", tool: "nih_projects_by_agency", args: i => ({ fiscal_year: 2015 + (i % 10), agencies: ["NCI", "NIAID", "NHLBI", "NIGMS", "NIA", "NIMH"] }) },
  {
    label: "code_mode",
    tool: "code_mode",
    args: i => ({
      tool: "usgs_earthquakes",
      tool_args: { minmagnitude: 4 + i / 10, limit: 200 },
      code: "const c={};for(const q of JSON.parse(DATA).data.items){const m=Math.floor(q.magnitude);c[m]=(c[m]||0)+1}console.log(JSON.stringify(c))",
    }),
  },
  // Over the 150 KB budget, so it is shortened.
  { label: "large result (budget fitting)", tool: "nws_glossary", args: () => ({}) },
  // Calls seconds apart, as an agent makes them: shows whether the upstream connection is reused.
  { label: "single request, 10s apart", tool: "clinical_trials_search", args: i => ({ condition: CONDITIONS[i % CONDITIONS.length] }), pauseMs: 10_000 },
];

const cacheHome = mkdtempSync(join(tmpdir(), "govdata-baseline-cache-"));
const server = spawn(process.execPath, ["--import", "./hosted/dist/index.js", "dist/server.js", "--transport", "httpStream", "--port", String(PORT)], {
  env: {
    ...process.env,
    XDG_CACHE_HOME: cacheHome,
    OTEL_EXPORTER_OTLP_ENDPOINT: OTLP,
    OTEL_SERVICE_NAME: SERVICE,
    // Jaeger takes traces only.
    OTEL_METRICS_EXPORTER: "none",
    OTEL_LOGS_EXPORTER: "none",
    OTEL_BSP_SCHEDULE_DELAY: "200",
  },
  stdio: ["ignore", "ignore", "inherit"],
});

try {
  await waitForHealth();
  const client = new Client({ name: "trace-baseline", version: "0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`)));
  for (const cache of ["cold", "warm"]) {
    for (const s of SCENARIOS) {
      for (let i = 0; i < RUNS; i++) {
        if (cache === "cold" && s.pauseMs) await sleep(s.pauseMs);
        const result = await client.callTool({ name: s.tool, arguments: s.args(i) }, undefined, { timeout: 120_000 });
        if (result.isError) console.error(`${s.tool} (${cache} ${i}): ${result.content?.[0]?.text?.slice(0, 200)}`);
      }
      console.error(`done: ${s.label}, ${cache}`);
    }
  }
  await client.close();
  await sleep(2_000); // let the last batch of spans reach Jaeger
} finally {
  server.kill();
  rmSync(cacheHome, { recursive: true, force: true });
}

console.log(report(await fetchSpans()));

async function waitForHealth() {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error(`server exited (${server.exitCode})`);
    if (await fetch(`http://127.0.0.1:${PORT}/health`).then(r => r.ok, () => false)) return;
    await sleep(500);
  }
  throw new Error("server did not become healthy");
}

/** This run's spans, flattened from Jaeger's OTLP JSON. */
async function fetchSpans() {
  const query = new URLSearchParams({
    "query.service_name": SERVICE,
    "query.start_time_min": new Date(Date.now() - 6 * 3_600_000).toISOString(),
    "query.start_time_max": new Date().toISOString(),
    "query.search_depth": "5000",
  });
  const res = await fetch(`${JAEGER}/api/v3/traces?${query}`);
  if (!res.ok) throw new Error(`Jaeger: HTTP ${res.status} ${await res.text()}`);
  const body = await res.json();
  return (body.result?.resourceSpans ?? []).flatMap(r => r.scopeSpans.flatMap(s => s.spans)).map(span => ({
    traceId: span.traceId,
    name: span.name,
    ms: Number(BigInt(span.endTimeUnixNano) - BigInt(span.startTimeUnixNano)) / 1e6,
    attributes: Object.fromEntries((span.attributes ?? []).map(a => [a.key, Object.values(a.value)[0]])),
  }));
}

/** Rows grouped by stage; tool calls are split by whether any request missed the cache. */
function report(spans) {
  const coldTraces = new Set(spans.filter(s => s.name === "cache.get" && !s.attributes["govdata.cache.hit"]).map(s => s.traceId));
  const groups = new Map();
  const add = (key, ms) => groups.set(key, [...(groups.get(key) ?? []), ms]);
  for (const s of spans) {
    if (s.name.startsWith("tools/call ")) add(`${s.name} (${coldTraces.has(s.traceId) ? "cold" : "warm"})`, s.ms);
    else if (s.name === "cache.get") add(`cache.get (${s.attributes["govdata.cache.hit"] ? "hit" : "miss"})`, s.ms);
    else if (s.attributes["server.address"] && s.attributes["url.full"]?.startsWith("http")) add(`upstream ${s.name} ${s.attributes["server.address"]}`, s.ms);
    // GET /mcp is the client's long-lived event stream, not a request.
    else if (s.name === "POST") add("inbound POST /mcp", s.ms);
    else if (s.name === "GET") continue;
    else add(s.name, s.ms);
  }
  const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
  const rows = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, values]) => {
    const sorted = values.sort((a, b) => a - b);
    return `| ${key} | ${sorted.length} | ${pct(sorted, 50).toFixed(2)} | ${pct(sorted, 95).toFixed(2)} | ${sorted.at(-1).toFixed(2)} |`;
  });
  return ["| Stage | n | p50 ms | p95 ms | max ms |", "|---|---:|---:|---:|---:|", ...rows].join("\n");
}
