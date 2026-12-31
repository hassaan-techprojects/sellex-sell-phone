import type { NextConfig } from "next";

// Security headers for every response. Catalogue images can come from any
// https host (entered in the admin), so img-src allows https:.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Staff API: /api/admin/* requests that no app route handles go to the
  // staff routes moved from the old Express server (src/pages/api/legacy).
  async rewrites() {
    return [{ source: "/api/admin/:path*", destination: "/api/legacy/admin/:path*" }];
  },
  // Old page addresses from the previous site.
  async redirects() {
    return [
      { source: "/admin.html", destination: "/admin", permanent: true },
      { source: "/account.html", destination: "/login", permanent: true },
      { source: "/index.html", destination: "/", permanent: true },
      { source: "/admin/sell-flow", destination: "/admin", permanent: false },
      { source: "/admin/cities", destination: "/admin/orders", permanent: false },
      { source: "/admin/pipeline", destination: "/admin/orders?view=board", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
