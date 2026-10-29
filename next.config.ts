import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Renders coordination-note PDFs in route handlers; load it from node_modules, not the bundle.
  serverExternalPackages: ["@react-pdf/renderer"],
};

export default nextConfig;
