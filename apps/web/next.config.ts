import type { NextConfig } from "next";
import { STATIC_SECURITY_HEADERS } from "./src/lib/security-headers";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Les paquets internes sont livrés en TypeScript source.
  transpilePackages: ["@loi-claire/config", "@loi-claire/db", "@loi-claire/editorial", "@loi-claire/search", "@loi-claire/ui"],
  async headers() {
    return [{ source: "/:path*", headers: STATIC_SECURITY_HEADERS }];
  },
};

export default config;
