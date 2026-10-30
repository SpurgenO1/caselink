import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev-mode "N" badge would show up in demo screen recordings.
  devIndicators: false,
  // Renders coordination-note PDFs in route handlers; load it from node_modules, not the bundle.
  serverExternalPackages: ["@react-pdf/renderer"],
  // pdfkit loads its built-in fonts (Helvetica, Times...) by computed path, which file tracing cannot see,
  // so Vercel would leave them out and every PDF would fail there.
  outputFileTracingIncludes: {
    "/api/v1/reports/**": ["./node_modules/pdfkit/js/standard-fonts/*.cjs"],
    "/api/v1/groups/**": ["./node_modules/pdfkit/js/standard-fonts/*.cjs"],
  },
};

export default nextConfig;
