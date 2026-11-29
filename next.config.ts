import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the dev server's generated files separate from `next build`.
  // Sharing .next makes a running dev server fail with ENOENT after a build.
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  output: "standalone",
  serverExternalPackages: ["@prisma/client", "node-cron"],
  reactStrictMode: true,
};

export default nextConfig;
