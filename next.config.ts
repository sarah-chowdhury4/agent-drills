import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
