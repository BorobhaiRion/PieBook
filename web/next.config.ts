import type { NextConfig } from "next";

/**
 * What a page may load and talk to. Injected code could then neither fetch more code from elsewhere, nor send anything away.
 * Next.js writes small scripts into its pages, so scripts inside a page stay allowed. Only development needs eval.
 */
const dev = process.env.NODE_ENV === "development";
const database = URL.canParse(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "") ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin : "";
const policy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${database}${dev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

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
      { source: "/((?!embed/).*)", headers: [{ key: "Content-Security-Policy", value: `${policy}; frame-ancestors 'self'` }] },
      { source: "/embed/:path*", headers: [{ key: "Content-Security-Policy", value: policy }] },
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
