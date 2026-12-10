/**
 * Live: the BEA request rules in src/apis/bea/sdk.ts still match what BEA
 * publishes (GetParameterList, GetParameterValues).
 */

import { describe, expect } from "vitest";
import { MNE_CLASSIFICATIONS, MNE_DIRECTIONS, YEAR_RULES, getParameterList, getParameterValues } from "../../src/apis/bea/sdk.js";
import { itWithKeys } from "./helpers.js";

const it = itWithKeys(["BEA_API_KEY"]);
// MNE spells the field "key", other datasets "Key".
const keys = async (parameter: string) =>
  (await getParameterValues("MNE", parameter)).map(v => v.Key ?? (v as { key?: string }).key).sort();

describe("BEA request rules (live)", () => {
  it("YEAR_RULES match each dataset's Year parameter", async () => {
    for (const [dataset, rule] of Object.entries(YEAR_RULES) as [string, { all: string; relative?: true }][]) {
      const year = (await getParameterList(dataset)).find(p => p.ParameterName.toLowerCase() === "year");
      expect(year, dataset).toBeDefined();
      // Regional publishes no AllValue but documents ALL.
      expect(year!.AllValue ?? "ALL", dataset).toBe(rule.all);
      expect(/^LAST/i.test(year!.ParameterDefaultValue ?? ""), dataset).toBe(Boolean(rule.relative));
    }
  }, 60_000);

  it("MNE_DIRECTIONS and MNE_CLASSIFICATIONS match GetParameterValues", async () => {
    expect(await keys("DirectionOfInvestment")).toEqual([...MNE_DIRECTIONS].sort());
    expect(await keys("Classification")).toEqual([...MNE_CLASSIFICATIONS].sort());
  }, 60_000);
});
