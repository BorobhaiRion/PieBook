import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { SITE_URL } from "@/lib/site";
import { columnAddresses } from "@/lib/columns";
import { storyAddresses } from "@/lib/stories";
import { writerAddresses } from "@/lib/writers";
import { TOPICS } from "@/lib/topics";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const [stories, columns, writers] = await Promise.all([storyAddresses(), columnAddresses(), writerAddresses()]);
  return [
    ...["", "/latest", "/archive", "/columns", "/forecasts", "/bangladesh", "/guess", "/weather", "/about", "/write-for-us", ...TOPICS.map((t) => `/topic/${t.slug}`)].map((path) => ({ url: SITE_URL + path })),
    ...stories.map((s) => ({ url: `${SITE_URL}/story/${s.id}`, lastModified: s.published_at })),
    ...writers.map((handle) => ({ url: `${SITE_URL}/by/${handle}` })),
    ...columns.map((c) => ({ url: `${SITE_URL}/columns/${c.id}`, lastModified: c.published_at })),
  ];
}
