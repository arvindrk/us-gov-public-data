/**
 * Postgres-safe JSON parameters and error classification (src/server/database.ts).
 */

import { describe, it, expect } from "vitest";
import { isContentError, toJsonParameter } from "../src/server/database.js";

const roundTrip = (value: unknown) => JSON.parse(toJsonParameter(value));

describe("toJsonParameter", () => {
  it("replaces NUL with U+FFFD in values and keys, at any depth", () => {
    expect(roundTrip({ starttime: "2021-03-01\u0000", ["a\u0000b"]: [{ c: "\u0000" }] }))
      .toEqual({ starttime: "2021-03-01\uFFFD", ["a\uFFFDb"]: [{ c: "\uFFFD" }] });
  });

  it("replaces lone surrogates and keeps surrogate pairs", () => {
    expect(roundTrip(["x\uD800", "\uDC00y", "\uDC00\uD800", "\uD83D\uDE00"])).toEqual(["x\uFFFD", "\uFFFDy", "\uFFFD\uFFFD", "\uD83D\uDE00"]);
  });

  it("leaves the six characters \\u0000 alone", () => {
    expect(roundTrip({ q: "\\u0000" })).toEqual({ q: "\\u0000" });
  });

  it("serializes like JSON.stringify when nothing needs cleaning", () => {
    const value = { a: 1, b: null, c: [true, "é"], d: new Date(0), e: undefined };
    expect(toJsonParameter(value)).toBe(JSON.stringify(value));
  });
});

describe("isContentError", () => {
  const pgError = (code: string) => Object.assign(new Error("refused"), { code });

  it("is true for data exceptions and constraint violations", () => {
    for (const code of ["22P02", "22P05", "22003", "23514", "23502"]) expect(isContentError(pgError(code))).toBe(true);
  });

  it("is false for connection, auth, schema and non-Postgres errors", () => {
    for (const code of ["08006", "28P01", "42703", "57P01", "ECONNREFUSED"]) expect(isContentError(pgError(code))).toBe(false);
    expect(isContentError(new Error("Query read timeout"))).toBe(false);
    expect(isContentError(undefined)).toBe(false);
  });
});
