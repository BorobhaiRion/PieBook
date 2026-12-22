import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Figures and share cards are drawn on the server (src/lib/draw.ts).
  serverExternalPackages: ["vega", "vega-lite", "@resvg/resvg-js"],
  outputFileTracingIncludes: { "/card/[id]/[file]": ["./assets/fonts/*"], "/figure/[id]/[file]": ["./assets/fonts/*"] },
  async redirects() {
    // Writers' pages moved when reporters and the AI got theirs.
    return [{ source: "/columns/by/:handle", destination: "/by/:handle", permanent: true }];
  },
  async headers() {
    const base = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    return [
      { source: "/:path*", headers: base },
      // Other sites may show a single figure, but never the pages with sign-in and voting.
      { source: "/((?!embed/).*)", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }] },
    ];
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
