// What /backend/* passes on in each direction (see app/backend/[...path]/route.ts).

/** The path under /backend: only the Data API and sign-in, never anything else on the backend's host. */
export function upstreamPath(pathname: string): string | null {
  const path = pathname.replace(/^\/backend\//, "/");
  if (/%2e|%2f|%5c|\\|\/\.{1,2}(\/|$)/i.test(path)) return null;
  return /^\/(rest|auth)\/[^/]/.test(path) ? path : null;
}

const REQUEST_HEADERS = [
  "accept",
  "accept-language",
  "accept-profile",
  "apikey",
  "authorization",
  "content-profile",
  "content-type",
  "origin", // The backend checks it on sign-in, so it must be the page's own, unchanged.
  "prefer",
  "range",
  "range-unit",
  "user-agent", // The firewall in front of the backend refuses requests without one.
  "x-client-info",
];

/** The request headers to send on, with only the backend's own cookies. */
export function requestHeaders(from: Headers): Headers {
  const to = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = from.get(name);
    if (value !== null) to.set(name, value);
  }
  from.forEach((value, name) => {
    if (name.startsWith("x-amplifygen3-")) to.set(name, value);
  });
  const cookies = (from.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .filter((c) => /^(__Host-|__Secure-)?amplifygen3\./.test(c));
  if (cookies.length) to.set("cookie", cookies.join("; "));
  return to;
}

// fetch has already decoded the body, and the connection headers belong to the other connection.
const DROPPED = /^(content-encoding|content-length|transfer-encoding|connection|keep-alive|set-cookie|cache-control|server|via|alt-svc|strict-transport-security|access-control-.*|x-amz-.*|x-cache)$/;

/** The response headers to send back. Answers depend on who is signed in, so nothing may store them. */
export function responseHeaders(from: Headers): Headers {
  const to = new Headers();
  from.forEach((value, name) => {
    if (!DROPPED.test(name)) to.set(name, value);
  });
  for (const cookie of from.getSetCookie()) to.append("set-cookie", cookie);
  to.set("cache-control", "private, no-store");
  return to;
}
