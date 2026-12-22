import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// The browser talks to the backend (Data API and auth), so its origin goes in connect-src.
function backendOrigin(): string {
  try {
    return new URL(process.env.AMPLIFY_BACKEND_URL ?? "").origin;
  } catch {
    return "";
  }
}

// script-src keeps 'unsafe-inline': every page carries inline <script> tags with its React data,
// and their content changes per page and per deploy, so no fixed hash covers them. Nonces would
// mean rendering every page per request, which cacheComponents and partial prerendering rule
// out, and Subresource Integrity (experimental.sri) hashes only script files, not these tags:
// tried, and the pages stopped loading (docs/app/guides/content-security-policy.md).
// What closes the gap instead, in production: require-trusted-types-for 'script'. The browser
// then refuses any string written into a script sink (innerHTML, eval, script.src), which is how
// an injected payload would run, unless public/trusted-types.js passes it; that policy passes
// only this site's own /_next/static/ files. Development skips it ('unsafe-eval' for hot reload).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self' ${backendOrigin()}`.trim(),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests", "require-trusted-types-for 'script'"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // The backend URL and publishable key are set by `aws amplifygen3 local run` and by every
  // Amplify deployment. Both are safe in browser code: the key only grants the anonymous role
  // (or the signed-in user's), and row level security protects the data.
  env: {
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL ?? "",
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "",
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
