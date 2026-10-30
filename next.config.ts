import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev-mode "N" badge would show up in demo screen recordings.
  devIndicators: false,
  // Renders coordination-note PDFs in route handlers; load it from node_modules, not the bundle.
  serverExternalPackages: ["@react-pdf/renderer", "pdfkit"],
};

export default nextConfig;
