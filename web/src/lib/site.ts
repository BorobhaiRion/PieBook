const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

/** The public address, used in feeds, the sitemap and link previews. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || (host ? `https://${host}` : "http://localhost:3000")
).replace(/\/+$/, "");
