import { fileURLToPath } from "node:url";
import { browserHeaders, privateCacheControl } from "./lib/browser-security";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
  productionBrowserSourceMaps: false,
  images: {
    maximumRedirects: 0,
    dangerouslyAllowLocalIP: false,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com"
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/*/image/upload/**"
      }
    ]
  },
  experimental: {
    optimizePackageImports: ["zustand"]
  },
  async headers() {
    const publicAssetHeaders = [
      {
        key: "Cache-Control",
        value: "public, max-age=86400, stale-while-revalidate=604800"
      }
    ];

    return [
      { source: "/:path*", headers: browserHeaders(process.env.NODE_ENV === "production", process.env.NEXT_PUBLIC_API_BASE_URL) },
      {
        source: "/:section(auth|account|admin|orders|cart|checkout|order-success|review)/:path*",
        headers: [
          { key: "Cache-Control", value: privateCacheControl },
          { key: "Referrer-Policy", value: "no-referrer" }
        ]
      },
      {
        source: "/hero/:path*",
        headers: publicAssetHeaders
      },
      {
        source: "/sections/:path*",
        headers: publicAssetHeaders
      }
    ];
  }
};

export default nextConfig;
