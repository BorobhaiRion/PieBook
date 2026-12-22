import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { SITE_URL } from "@/lib/site";
import { listStories } from "@/lib/stories";
import { TOPICS } from "@/lib/topics";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const stories = await listStories({ limit: 1000 });
  return [
    ...["", "/latest", "/forecasts", "/about", ...TOPICS.map((t) => `/topic/${t.slug}`)].map((path) => ({ url: SITE_URL + path })),
    ...stories.filter((s) => !s.is_sample).map((s) => ({ url: `${SITE_URL}/story/${s.id}`, lastModified: s.published_at })),
  ];
}
