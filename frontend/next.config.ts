import type { NextConfig } from "next";

// `PAYNET_STATIC=1` builds a fully static export for Cloudflare Pages.
// Local development keeps the default Next.js server.
const staticExport = process.env.PAYNET_STATIC === "1";

const nextConfig: NextConfig = {
  ...(staticExport
    ? {
        output: "export" as const,
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
  cacheComponents: !staticExport,
  partialPrefetching: !staticExport,
  allowedDevOrigins: ["127.0.0.1"],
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
