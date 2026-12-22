import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { SITE_URL } from "@/lib/site";
import { columnAddresses } from "@/lib/columns";
import { storyAddresses } from "@/lib/stories";
import { TOPICS } from "@/lib/topics";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const [stories, columns] = await Promise.all([storyAddresses(), columnAddresses()]);
  return [
    ...["", "/latest", "/archive", "/columns", "/forecasts", "/about", ...TOPICS.map((t) => `/topic/${t.slug}`)].map((path) => ({ url: SITE_URL + path })),
    ...stories.map((s) => ({ url: `${SITE_URL}/story/${s.id}`, lastModified: s.published_at })),
    ...columns.map((c) => ({ url: `${SITE_URL}/columns/${c.id}`, lastModified: c.published_at })),
  ];
}
