import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lead-Import: Excel-/CSV-Dateien bis 10 MB über Server Actions
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};

export default nextConfig;
