import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The render worker uses Remotion; keep it out of the web bundle.
  serverExternalPackages: ["@remotion/renderer", "@remotion/bundler"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
