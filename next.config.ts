import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next.js Route Handlers run as Vercel Functions; do not use static export.
  outputFileTracingIncludes: {
    "/api/[...path]": ["./public/data/**/*.json"],
  },
  async rewrites() {
    return [{ source: "/vision/booth-map/hall", destination: "/vision/booth-map/hall.html" }];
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
