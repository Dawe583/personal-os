import { randomUUID } from "node:crypto";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_SW_BUILD: randomUUID() },
  // The dev-tools badge overlapped the mobile dock and page headers; this app does not use it.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Phosphor ships ~1500 icons from one entry point; load only the ones imported.
    optimizePackageImports: ["@phosphor-icons/react"],
    // Instant-navigation warnings show as a persistent "1 Insight" badge on every page.
    instantInsights: { validationLevel: "manual-warning" },
  },
  async headers() {
    return [
      {
        // The worker must never be served from a cache, or an installed app could not pick up a new release.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        // Browsers re-read the manifest when checking an installed app for updates; let them revalidate every time.
        source: "/manifest.webmanifest",
        headers: [
          { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
      {
        // Icons are regenerated under the same names, so a day is the longest a stale one may live.
        source: "/icons/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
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
