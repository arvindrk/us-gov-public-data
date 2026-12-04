/**
 * Computes the next release version for the Prepare Release workflow.
 *
 * Releases use SemVer X.Y.Z. By default the patch number of the latest version
 * published to npm, tagged in git, or in package.json is bumped; BUMP=minor or
 * BUMP=major bumps those parts instead. An explicit VERSION_OVERRIDE must be a
 * plain X.Y.Z greater than every existing version.
 *
 * Usage:
 *   node scripts/release-version.mjs                       # next patch
 *   BUMP=minor node scripts/release-version.mjs
 *   VERSION_OVERRIDE=1.0.0 node scripts/release-version.mjs
 *
 * Writes "version=<v>" to $GITHUB_OUTPUT when set, otherwise to stdout.
 */

import { execFileSync, execSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const PLAIN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SEMVER = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

const BUMPS = ["patch", "minor", "major"];

/** The version after `version` for a bump type: bump("1.2.3", "minor") → "1.3.0". */
export function bump(version, type = "patch") {
  const v = parseVersion(version);
  if (!v) throw new Error(`Cannot bump "${version}".`);
  if (type === "major") return `${v.major + 1}.0.0`;
  if (type === "minor") return `${v.major}.${v.minor + 1}.0`;
  if (type === "patch") return `${v.major}.${v.minor}.${v.patch + 1}`;
  throw new Error(`Invalid bump "${type}": use ${BUMPS.join(", ")}.`);
}

/** Parses a SemVer string (optional leading "v"); null if invalid. */
export function parseVersion(version) {
  const m = SEMVER.exec(String(version).trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease: m[4] ?? null };
}

function comparePrerelease(a, b) {
  const pa = a.split("."), pb = b.split(".");
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === undefined) return -1;
    if (pb[i] === undefined) return 1;
    const na = /^\d+$/.test(pa[i]), nb = /^\d+$/.test(pb[i]);
    if (na && nb) {
      const d = Number(pa[i]) - Number(pb[i]);
      if (d) return Math.sign(d);
    } else if (na !== nb) {
      return na ? -1 : 1;
    } else if (pa[i] !== pb[i]) {
      return pa[i] < pb[i] ? -1 : 1;
    }
  }
  return 0;
}

/** SemVer precedence: -1, 0 or 1. Build metadata is ignored. */
export function compareVersions(a, b) {
  const pa = parseVersion(a), pb = parseVersion(b);
  if (!pa || !pb) throw new Error(`Cannot compare "${a}" and "${b}".`);
  for (const k of ["major", "minor", "patch"]) {
    if (pa[k] !== pb[k]) return pa[k] < pb[k] ? -1 : 1;
  }
  if (pa.prerelease === pb.prerelease) return 0;
  if (pa.prerelease === null) return 1;
  if (pb.prerelease === null) return -1;
  return comparePrerelease(pa.prerelease, pb.prerelease);
}

/**
 * The version to release: the override if given, else the latest existing
 * release bumped by `bump` (default patch). Throws if it is not a plain X.Y.Z,
 * already exists, or does not sort after every existing version.
 *
 * @param {{ override?: string, bump?: string, existing: string[] }} options
 * @returns {string}
 */
export function nextVersion({ override, bump: type = "patch", existing }) {
  const known = existing.map(v => String(v).trim().replace(/^v/, "")).filter(v => parseVersion(v));
  const latest = known.reduce((max, v) => (max === null || compareVersions(v, max) > 0 ? v : max), null);
  const latestRelease = known.filter(v => PLAIN.test(v)).reduce((max, v) => (max === null || compareVersions(v, max) > 0 ? v : max), null);
  const explicit = Boolean(override && override.trim());
  const candidate = explicit ? override.trim().replace(/^v/, "") : bump(latestRelease ?? "0.0.0", (type || "patch").trim());

  if (!PLAIN.test(candidate)) {
    throw new Error(`Invalid version "${candidate}": use X.Y.Z without a prerelease or build suffix.`);
  }
  if (known.some(v => compareVersions(v, candidate) === 0)) {
    throw new Error(`Version ${candidate} already exists.`);
  }
  if (latest && compareVersions(candidate, latest) <= 0) {
    throw new Error(`Version ${candidate} must be greater than the latest existing version ${latest}.`);
  }
  return candidate;
}

/** Versions from `npm view <pkg> versions --json` output (a string when there is only one). */
export function parseNpmVersions(output) {
  const parsed = JSON.parse(output.trim() || "[]");
  return Array.isArray(parsed) ? parsed : [parsed];
}

function run(cmd, args) {
  const opts = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
  // npm is a .cmd shim on Windows, which needs a shell; the arguments here are constants.
  return process.platform === "win32" ? execSync([cmd, ...args].join(" "), opts) : execFileSync(cmd, args, opts);
}

function publishedVersions(pkg) {
  try {
    return parseNpmVersions(run("npm", ["view", pkg, "versions", "--json"]));
  } catch (err) {
    if (/E404/.test(`${err.stdout ?? ""}${err.stderr ?? ""}`)) return []; // never published
    throw err;
  }
}

function gitTags() {
  return run("git", ["tag", "--list", "v*"]).split("\n").map(t => t.trim()).filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { name, version: current } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    const version = nextVersion({
      override: process.env.VERSION_OVERRIDE,
      bump: process.env.BUMP,
      existing: [current, ...publishedVersions(name), ...gitTags()],
    });
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
    else process.stdout.write(`version=${version}\n`);
    console.log(`Release version: ${version}`);
  } catch (err) {
    console.log(`::error::${err.message}`);
    process.exit(1);
  }
}
