import { describe, expect, it } from "vitest";
import { requestHeaders, responseHeaders, upstreamPath } from "../lib/backend-proxy";

describe("upstreamPath", () => {
  it("passes on the Data API and sign-in", () => {
    expect(upstreamPath("/backend/rest/drills")).toBe("/rest/drills");
    expect(upstreamPath("/backend/rest/rpc/study_status")).toBe("/rest/rpc/study_status");
    expect(upstreamPath("/backend/auth/sign-in/email")).toBe("/auth/sign-in/email");
  });
  it.each(["/backend/health", "/backend/rest", "/backend/rest/", "/backend/authx/a", "/backend//example.com/rest/a", "/backend/rest/../admin", "/backend/rest/%2e%2e/admin", "/backend/rest/a%2f..%2fb", "/backend/rest/..\\admin"])(
    "refuses %s",
    (path) => expect(upstreamPath(path)).toBeNull(),
  );
});

describe("requestHeaders", () => {
  it("keeps the caller's key, token, origin and session, and nothing else", () => {
    const sent = requestHeaders(
      new Headers({
        apikey: "k",
        authorization: "Bearer t",
        origin: "https://site.example.com",
        cookie: "theme=dark; __Host-amplifygen3.session_token=abc; amplifygen3.x=1; not-amplifygen3.y=2",
        "x-amplifygen3-locale": "en",
        "x-forwarded-host": "evil.example.com",
        host: "site.example.com",
      }),
    );
    expect(Object.fromEntries(sent)).toEqual({
      apikey: "k",
      authorization: "Bearer t",
      origin: "https://site.example.com",
      cookie: "__Host-amplifygen3.session_token=abc; amplifygen3.x=1",
      "x-amplifygen3-locale": "en",
    });
  });
});

describe("responseHeaders", () => {
  it("keeps every cookie apart and never lets an answer be stored", () => {
    const from = new Headers({ "content-type": "application/json", "content-encoding": "gzip", "content-range": "0-1/2", "cache-control": "public, max-age=60" });
    from.append("set-cookie", "a=; Max-Age=0");
    from.append("set-cookie", "a=1; Expires=Thu, 01 Jan 2032 00:00:00 GMT");
    const to = responseHeaders(from);
    expect(to.getSetCookie()).toEqual(["a=; Max-Age=0", "a=1; Expires=Thu, 01 Jan 2032 00:00:00 GMT"]);
    expect(to.get("cache-control")).toBe("private, no-store");
    expect(to.get("content-encoding")).toBeNull();
    expect(to.get("content-range")).toBe("0-1/2");
  });
});
