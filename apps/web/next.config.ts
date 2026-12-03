import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  experimental: {
    // Buildertrend exports are uploaded through a Server Action (limit 8 MB
    // in lib/imports.ts, plus room for the form encoding). Plan and document
    // files go straight to Supabase Storage instead, so they aren't limited here.
    serverActions: { bodySizeLimit: "9mb" },
  },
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
