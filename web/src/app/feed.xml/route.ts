import { SITE_URL } from "@/lib/site";
import { listStories } from "@/lib/stories";

const esc = (s: string) =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function GET() {
  const items = (await listStories({ limit: 30 })).filter((s) => !s.is_sample).map((s) => `<item>
<title>${esc(s.title)}</title>
<link>${SITE_URL}/story/${s.id}</link>
<guid>${SITE_URL}/story/${s.id}</guid>
<category>${esc(s.topic)}</category>
<pubDate>${new Date(s.published_at).toUTCString()}</pubDate>
<description>${esc(s.summary)}</description>
</item>`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>PieBook</title><link>${SITE_URL}</link><description>International news in figures</description><language>en</language>
${items.join("\n")}
</channel></rss>`,
    { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, s-maxage=300, stale-while-revalidate=600" } },
  );
}
