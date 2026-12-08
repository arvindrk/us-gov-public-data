/**
 * Caller identity from request headers (src/server/caller.ts).
 */

import { describe, it, expect } from "vitest";
import { callerFromRequest } from "../src/server/caller.js";

const cloudflareHeaders = {
  "cf-connecting-ip": "203.0.113.7",
  "cf-ipcountry": "US",
  "cf-region": "Ohio",
  "cf-region-code": "OH",
  "cf-ipcity": "Columbus",
  "cf-postal-code": "43215",
  "cf-timezone": "America/New_York",
  "cf-ipcontinent": "NA",
  "cf-iplatitude": "39.96",
  "cf-iplongitude": "-83.00",
  "user-agent": "claude-code/2.1",
};

describe("callerFromRequest", () => {
  it("reads IP and location from Cloudflare when trusted", () => {
    expect(callerFromRequest({ headers: cloudflareHeaders, socket: { remoteAddress: "10.0.0.2" } }, true)).toEqual({
      ip: "203.0.113.7",
      userAgent: "claude-code/2.1",
      country: "US",
      region: "Ohio",
      regionCode: "OH",
      city: "Columbus",
      postalCode: "43215",
      timezone: "America/New_York",
      continent: "NA",
      latitude: 39.96,
      longitude: -83,
    });
  });

  it("ignores Cloudflare headers when not trusted, using the socket address", () => {
    const caller = callerFromRequest({ headers: cloudflareHeaders, socket: { remoteAddress: "10.0.0.2" } }, false);
    expect(caller.ip).toBe("10.0.0.2");
    expect(caller.userAgent).toBe("claude-code/2.1");
    expect([caller.country, caller.city, caller.latitude]).toEqual([null, null, null]);
  });

  it("falls back to the socket address without cf-connecting-ip", () => {
    expect(callerFromRequest({ headers: {}, socket: { remoteAddress: "198.51.100.4" } }, true).ip).toBe("198.51.100.4");
    expect(callerFromRequest({ headers: {} }, true).ip).toBeNull();
  });

  it("treats Cloudflare's unknown country and bad coordinates as missing", () => {
    const caller = callerFromRequest({ headers: { "cf-ipcountry": "XX", "cf-iplatitude": "n/a", "cf-iplongitude": "" } }, true);
    expect([caller.country, caller.latitude, caller.longitude]).toEqual([null, null, null]);
  });

  it("takes the first value of a repeated header", () => {
    expect(callerFromRequest({ headers: { "user-agent": ["first", "second"] as unknown as string } }, true).userAgent).toBe("first");
  });
});
