/**
 * Release version policy (scripts/release-version.mjs), used by the Prepare
 * Release workflow.
 */

import { describe, it, expect } from "vitest";
import { bump, compareVersions, nextVersion, parseNpmVersions, parseVersion } from "../scripts/release-version.mjs";

const existing = ["0.0.0-stage", "0.0.1", "0.0.2", "v0.1.0", "v0.1.1"];

describe("bump", () => {
  it("bumps the requested part and resets the lower ones", () => {
    expect(bump("1.2.3")).toBe("1.2.4");
    expect(bump("1.2.3", "minor")).toBe("1.3.0");
    expect(bump("1.2.3", "major")).toBe("2.0.0");
  });

  it("rejects unknown bump types and invalid versions", () => {
    expect(() => bump("1.2.3", "huge")).toThrow(/Invalid bump/);
    expect(() => bump("latest")).toThrow(/Cannot bump/);
  });
});

describe("compareVersions", () => {
  it("orders by numeric components, not strings", () => {
    expect(compareVersions("0.10.0", "0.9.30")).toBe(1);
    expect(compareVersions("0.0.4", "0.0.14")).toBe(-1);
    expect(compareVersions("v0.0.14", "0.0.14")).toBe(0);
  });

  it("sorts a prerelease suffix before the release (why overrides must be plain X.Y.Z)", () => {
    expect(compareVersions("0.0.0-stage", "0.0.1")).toBe(-1);
    expect(compareVersions("1.0.0-alpha", "1.0.0-alpha.1")).toBe(-1);
    expect(compareVersions("1.0.0-alpha.2", "1.0.0-alpha.10")).toBe(-1);
    expect(compareVersions("1.0.0-1", "1.0.0-alpha")).toBe(-1);
  });

  it("ignores build metadata", () => {
    expect(compareVersions("1.2.3+build.5", "1.2.3")).toBe(0);
  });

  it("rejects non-SemVer input", () => {
    expect(parseVersion("0.01.1")).toBeNull();
    expect(parseVersion("0.1")).toBeNull();
    expect(() => compareVersions("latest", "1.0.0")).toThrow(/Cannot compare/);
  });
});

describe("nextVersion", () => {
  it("defaults to the next patch after the latest release", () => {
    expect(nextVersion({ existing })).toBe("0.1.2");
  });

  it("bumps minor or major on request", () => {
    expect(nextVersion({ existing, bump: "minor" })).toBe("0.2.0");
    expect(nextVersion({ existing, bump: "major" })).toBe("1.0.0");
  });

  it("ignores prereleases such as npm's 0.0.0-stage placeholder when bumping", () => {
    expect(nextVersion({ existing: ["0.0.0-stage", "0.0.1"] })).toBe("0.0.2");
  });

  it("accepts an explicit version greater than everything published or tagged", () => {
    expect(nextVersion({ override: "0.2.0", existing })).toBe("0.2.0");
    expect(nextVersion({ override: " v1.0.0 ", existing })).toBe("1.0.0");
  });

  it("rejects prerelease, malformed, existing, and older overrides", () => {
    expect(() => nextVersion({ override: "0.2.0-2", existing })).toThrow(/without a prerelease/);
    expect(() => nextVersion({ override: "0.2", existing })).toThrow(/Invalid version/);
    expect(() => nextVersion({ override: "$(id)", existing })).toThrow(/Invalid version/);
    expect(() => nextVersion({ override: "0.1.0", existing })).toThrow(/already exists/);
    expect(() => nextVersion({ override: "0.0.9", existing })).toThrow(/greater than the latest existing version 0\.1\.1/);
  });

  it("treats an empty override as unset", () => {
    expect(nextVersion({ override: "  ", existing })).toBe("0.1.2");
  });

  it("starts at 0.0.1 for a package with no versions", () => {
    expect(nextVersion({ existing: [] })).toBe("0.0.1");
  });
});

describe("parseNpmVersions", () => {
  it("handles the array and single-string forms of npm view --json", () => {
    expect(parseNpmVersions('[\n  "0.0.1",\n  "0.0.2"\n]\n')).toEqual(["0.0.1", "0.0.2"]);
    expect(parseNpmVersions('"1.0.0"')).toEqual(["1.0.0"]);
    expect(parseNpmVersions("")).toEqual([]);
  });
});
