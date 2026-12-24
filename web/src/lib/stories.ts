import { cache } from "react";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { sampleStories } from "./sample-data";
import { createPublicClient } from "./supabase/public";
import { createClient } from "./supabase/server";
import { supabaseConfigured } from "./supabase/config";
import type { Figure, Story } from "./types";

const storySelect = (handle: string) => `
  id, title, summary, source_url, published_at, score, topic, checked_by, prompt,
  sources ( name ),
  story_sources ( url, label ),
  profiles!stories_author_id_fkey ( display_name, role ${handle} ),
  figures ( id, kind, chart_spec, data, is_prediction )
`;

export type Row = {
  id: number;
  title: string;
  summary: string;
  source_url: string;
  published_at: string;
  score: number;
  topic: string;
  checked_by: Story["checked_by"];
  prompt: string | null;
  sources: { name: string } | null;
  story_sources: Story["sources"];
  profiles: { display_name: string; role: string; handle?: string | null } | null;
  figures: Figure[];
  live?: boolean;
};

export const siteName = (url: string) => {
  const { hostname, pathname } = new URL(url);
  // "github.com" says nothing about who made the data.
  return hostname === "github.com" ? `${pathname.split("/")[1]} on GitHub` : hostname.replace(/^www\./, "");
};

/** Creative stories mix several pages, so they name each site. */
function sourceName(r: Row): string {
  if (!r.story_sources.length) return r.sources?.name ?? siteName(r.source_url);
  const sites = [...new Set(r.story_sources.map((s) => siteName(s.url)))];
  return sites.length > 3 ? `${sites.slice(0, 2).join(", ")} and ${sites.length - 2} more` : sites.join(", ");
}

export const toStory = (r: Row): Story => ({
  id: r.id,
  title: r.title,
  summary: r.summary,
  source_url: r.source_url,
  source_name: sourceName(r),
  author_name: r.profiles?.display_name ?? "Unknown",
  author_handle: r.profiles?.handle ?? null,
  by_ai: r.profiles?.role === "ai_reporter",
  published_at: r.published_at,
  score: r.score,
  topic: r.topic,
  checked_by: r.checked_by,
  prompt: r.prompt,
  sources: r.story_sources,
  figure: r.figures[0] ?? null,
  live: r.live ?? true,
});

/** The website can be newer than the database for a while: the newest migration has not been run yet. */
export const missing = (error: { code?: string } | null) => error?.code === "PGRST202";

/** Asks for writers' page addresses, or does without them on a database that has none yet. */
async function withHandles<T extends { error: { code?: string } | null }>(read: (select: string) => PromiseLike<T>): Promise<T> {
  const result = await read(storySelect(", handle"));
  return result.error?.code === "42703" ? read(storySelect("")) : result;
}

export type ListOptions = {
  topic?: string;
  forecasts?: boolean;
  /** "top" = most upvoted first, leaving out stories without upvotes. */
  sort?: "new" | "top";
  limit?: number;
  offset?: number;
};

// The database only shows live stories: a week from approval, or up to 9 days for the three
// most upvoted (0015_week_long_stories.sql).
// These read as a signed-out visitor, so the results are the same for everyone and hold nothing private.

export async function listStories({ topic, forecasts, sort = "new", limit = 20, offset = 0 }: ListOptions = {}): Promise<Story[]> {
  if (!supabaseConfigured) {
    return sampleStories
      .filter((s) => (!topic || s.topic === topic) && (!forecasts || s.figure?.is_prediction))
      .slice(offset, offset + limit);
  }
  await connection();
  const { data, error } = await withHandles((select) => {
    let query = createPublicClient().from("stories").select(select).eq("status", "published");
    if (topic) query = query.eq("topic", topic);
    if (forecasts) query = query.eq("is_forecast", true);
    if (sort === "top") {
      query = query.gt("score", 0).order("score", { ascending: false });
    }
    return query.order("published_at", { ascending: false }).range(offset, offset + limit - 1);
  });
  if (error) throw new Error(`Failed to load stories: ${error.message}`);
  return (data as unknown as Row[]).map(toStory);
}

export async function searchStories(text: string, limit = 20, offset = 0): Promise<Story[]> {
  if (!text.trim()) return [];
  if (!supabaseConfigured) {
    const needle = text.trim().toLowerCase();
    return sampleStories.filter((s) => `${s.title} ${s.summary}`.toLowerCase().includes(needle)).slice(offset, offset + limit);
  }
  await connection();
  const db = createPublicClient();
  const all = await db.rpc("search_all_stories", { p_query: text, p_limit: limit, p_offset: offset });
  if (!all.error) return (all.data as Row[]).map(toStory);
  if (!missing(all.error)) throw new Error(`Search failed: ${all.error.message}`);
  const { data: hits, error } = await db.rpc("search_stories", { p_query: text, p_limit: limit, p_offset: offset });
  if (error) throw new Error(`Search failed: ${error.message}`);
  const ids = (hits as { id: number }[]).map((h) => h.id);
  if (!ids.length) return [];
  const { data, error: loadError } = await db.from("stories").select(storySelect("")).in("id", ids);
  if (loadError) throw new Error(`Search failed: ${loadError.message}`);
  return (data as unknown as Row[]).map(toStory).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

/** Live and ended stories about Bangladesh, newest first. */
export async function bangladeshStories(): Promise<Story[]> {
  const found = await searchStories("bangladesh or bangladeshi or dhaka or rohingya", 50);
  return found.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
}

/** Stories that have ended, newest first. */
export async function listArchive({ topic, limit = 20, offset = 0 }: Pick<ListOptions, "topic" | "limit" | "offset"> = {}): Promise<Story[]> {
  if (!supabaseConfigured) return [];
  await connection();
  return readArchive({ topic, limit, offset });
}

/** The newest ended stories, for thin days and the game. Read at most once a minute, because every front page asks. */
export async function recentArchive(): Promise<Story[]> {
  if (!supabaseConfigured) return [];
  return cachedArchive();
}

async function cachedArchive(): Promise<Story[]> {
  "use cache";
  cacheLife("minutes");
  return readArchive({ limit: 12 });
}

async function readArchive({ topic, limit, offset = 0 }: Pick<ListOptions, "topic" | "limit" | "offset">): Promise<Story[]> {
  const { data, error } = await createPublicClient().rpc("archived_stories", { p_topic: topic ?? null, p_limit: limit, p_offset: offset });
  if (missing(error)) return [];
  if (error) throw new Error(`Failed to load the archive: ${error.message}`);
  return (data as Row[]).map(toStory);
}

/** Every published story's number and date, for the sitemap. */
export async function storyAddresses(): Promise<{ id: number; published_at: string }[]> {
  if (!supabaseConfigured) return [];
  await connection();
  const { data, error } = await createPublicClient().rpc("story_addresses");
  if (missing(error)) return listStories({ limit: 1000 });
  if (error) throw new Error(`Failed to load stories: ${error.message}`);
  return data;
}

/** cache(): the page and its metadata ask for the same story, but it is read once. */
export const getStory = cache(async (id: number): Promise<Story | null> => {
  if (!supabaseConfigured) return sampleStories.find((s) => s.id === id) ?? null;
  await connection();
  const db = createPublicClient();
  const any = await db.rpc("published_story", { p_story: id });
  if (!any.error) return any.data ? toStory(any.data as Row) : null;
  if (!missing(any.error)) throw new Error(`Failed to load story: ${any.error.message}`);
  const { data, error } = await db
    .from("stories")
    .select(storySelect(""))
    .eq("id", id)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw new Error(`Failed to load story: ${error.message}`);
  return data ? toStory(data as unknown as Row) : null;
});

/** The signed-in reader's own votes: story id → 1 or -1. */
export async function getMyVotes(userId: string, storyIds: number[]): Promise<Map<number, number>> {
  if (!storyIds.length) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase.from("votes").select("story_id, value").eq("user_id", userId).in("story_id", storyIds);
  if (error) throw new Error(`Failed to load votes: ${error.message}`);
  return new Map(data.map((v) => [v.story_id as number, v.value as number]));
}
