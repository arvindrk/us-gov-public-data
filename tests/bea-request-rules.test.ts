/**
 * BEA requests follow the published parameter rules (src/apis/bea/sdk.ts),
 * so bad requests are refused before they spend the shared key's error budget.
 * Includes the failures logged in production.
 */

import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { buildToolRegistry } from "../src/server/tool-registry.js";
import { InvalidRequestError } from "../src/shared/errors.js";
import beaModule from "../src/apis/bea/index.js";
import { YEAR_RULES, clearCache, getMultinationalEnterprises, resolveYear, type BeaDataset } from "../src/apis/bea/sdk.js";

const NOW = new Date("2026-12-09T12:00:00Z");
const registry = buildToolRegistry([beaModule]);

beforeEach(() => {
  clearCache();
  vi.stubEnv("BEA_API_KEY", "test-bea-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Stub BEA: every request gets one data row. Returns the requests' query parameters. */
function stubBea() {
  const calls: URLSearchParams[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(new URL(url).searchParams);
    const row = { SeriesCode: "A191RL", LineDescription: "GDP", TimePeriod: "2025Q3", DataValue: "1.0", GeoName: "Ohio", Year: "2025" };
    return new Response(JSON.stringify({ BEAAPI: { Results: { Data: [row] } } }), { status: 200 });
  }));
  return calls;
}

describe("resolveYear", () => {
  it("expands LAST5 and LAST10 to explicit years outside Regional", () => {
    expect(resolveYear("NIPA", "LAST5", NOW)).toBe("2022,2023,2024,2025,2026");
    expect(resolveYear("FixedAssets", "last10", NOW)).toBe("2017,2018,2019,2020,2021,2022,2023,2024,2025,2026");
    expect(resolveYear("Regional", "LAST5", NOW)).toBe("LAST5");
  });

  it("sends each dataset's own all-years value", () => {
    expect(resolveYear("NIPA", "ALL", NOW)).toBe("X");
    expect(resolveYear("GDPbyIndustry", "x", NOW)).toBe("ALL");
    expect(resolveYear("MNE", "ALL", NOW)).toBe("all");
  });

  it("accepts years and lists of years, with spaces", () => {
    expect(resolveYear("ITA", "2024, 2025", NOW)).toBe("2024,2025");
    expect(resolveYear("NIPA", "2026,2027", NOW)).toBe("2026,2027");
  });

  it.each([
    ["words", "ledger invoice march"],
    ["a range", "2020-2024"],
    ["a short year", "24"],
    ["an empty value", ""],
    ["a trailing comma", "2024,"],
  ])("refuses %s", (_label, year) => {
    expect(() => resolveYear("NIPA", year, NOW)).toThrow(InvalidRequestError);
  });

  it("refuses a list of only future years, which BEA rejects", () => {
    expect(() => resolveYear("NIPA", "2027,2028", NOW)).toThrow(/no data for 2027,2028 yet; ask for 2026 or earlier/);
  });
});

describe("BEA data tools", () => {
  // Arguments each tool needs; the rest take {}.
  const required: Record<string, Record<string, unknown>> = {
    bea_multinational_enterprises: { direction_of_investment: "outward", classification: "Country", year: "LAST5" },
    bea_input_output: { table_id: "56", year: "LAST5" },
  };

  it.each(registry.entries().filter(e => e.name !== "bea_dataset_info").map(e => e.name))(
    "%s sends a Year its dataset accepts",
    async name => {
      const calls = stubBea();
      const call = await registry.invoke(name, required[name] ?? {});
      expect(call.ok, call.ok ? "" : call.message).toBe(true);
      const [params] = calls;
      const dataset = params.get("DataSetName") as BeaDataset;
      const rule: { all: string; relative?: true } = YEAR_RULES[dataset];
      const year = params.get("Year") ?? "";
      expect(year === rule.all || /^\d{4}(,\d{4})*$/.test(year) || (rule.relative && /^LAST(5|10)$/.test(year))).toBe(true);
    },
  );

  it("bea_gdp_national with no arguments asks for the last five years (Neon rows 61 and 63)", async () => {
    const calls = stubBea();
    const call = await registry.invoke("bea_gdp_national", {});
    expect(call.ok).toBe(true);
    const year = new Date().getUTCFullYear();
    expect(calls[0].get("Year")).toBe([4, 3, 2, 1, 0].map(n => year - n).join(","));
  });

  it("bea_multinational_enterprises refuses free text before calling BEA (Neon row 60)", async () => {
    const calls = stubBea();
    const call = await registry.invoke("bea_multinational_enterprises", {
      year: "ledger invoice march", country: "US", industry: "march ledger order", series_id: "2026 order invoice sample",
      classification: "ledger", direction_of_investment: "order north total",
    });
    expect(call).toMatchObject({ ok: false, kind: "execution_error" });
    expect(!call.ok && call.error).toBeInstanceOf(InvalidRequestError);
    expect(calls).toEqual([]);
  });
});

describe("getMultinationalEnterprises", () => {
  it("sends values as BEA spells them, and the official NonbankAffiliatesOnly name", async () => {
    const calls = stubBea();
    await getMultinationalEnterprises({
      directionOfInvestment: "Parent", classification: "countrybyindustry", year: "2024", ownershipLevel: "0", nonBankAffiliatesOnly: "1",
    });
    const params = calls[0];
    expect([params.get("DirectionOfInvestment"), params.get("Classification"), params.get("NonbankAffiliatesOnly")])
      .toEqual(["parent", "CountryByIndustry", "1"]);
  });

  it.each([
    ["a parent request without OwnershipLevel", { directionOfInvestment: "parent", nonBankAffiliatesOnly: "1" }, /OwnershipLevel .* is required for parent/],
    ["a state request without NonbankAffiliatesOnly", { directionOfInvestment: "state", ownershipLevel: "1" }, /NonbankAffiliatesOnly .* is required for state/],
    ["an OwnershipLevel other than 0 or 1", { directionOfInvestment: "outward", ownershipLevel: "2" }, /OwnershipLevel must be one of 0, 1/],
    ["an unknown classification", { directionOfInvestment: "outward", classification: "Region" }, /Classification must be one of/],
  ])("refuses %s", async (_label, opts, message) => {
    const calls = stubBea();
    await expect(getMultinationalEnterprises({ classification: "Country", year: "2024", ...opts } as never)).rejects.toThrow(message);
    expect(calls).toEqual([]);
  });
});
