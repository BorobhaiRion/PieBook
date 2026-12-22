import type { NextRequest } from "next/server";
import { publicJson } from "@/lib/public-json";
import { listStories } from "@/lib/stories";
import { topicBySlug } from "@/lib/topics";

const PAGE = 20;

/** /api/feed?topic=economy&page=2 (topic can also be "forecasts") */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("topic");
  const page = Math.min(500, Math.max(1, Number.parseInt(request.nextUrl.searchParams.get("page") ?? "1", 10) || 1));
  const topic = slug && slug !== "forecasts" ? topicBySlug(slug) : undefined;
  if (slug && slug !== "forecasts" && !topic) return publicJson({ error: "Unknown topic" }, 404);
  return publicJson(await listStories({ topic: topic?.name, forecasts: slug === "forecasts", limit: PAGE, offset: (page - 1) * PAGE }));
}
