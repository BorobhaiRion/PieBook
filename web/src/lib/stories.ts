import { cache } from "react";
import { connection } from "next/server";
import { sampleStories } from "./sample-data";
import { createPublicClient } from "./supabase/public";
import { createClient } from "./supabase/server";
import { supabaseConfigured } from "./supabase/config";
import type { Figure, Story } from "./types";

const STORY_SELECT = `
  id, title, summary, source_url, published_at, score, topic, checked_by,
  sources ( name ),
  profiles!stories_author_id_fkey ( display_name, role ),
  figures ( id, kind, chart_spec, data, is_prediction )
`;

type Row = {
  id: number;
  title: string;
  summary: string;
  source_url: string;
  published_at: string;
  score: number;
  topic: string;
  checked_by: Story["checked_by"];
  sources: { name: string } | null;
  profiles: { display_name: string; role: string } | null;
  figures: Figure[];
};

const toStory = (r: Row): Story => ({
  id: r.id,
  title: r.title,
  summary: r.summary,
  source_url: r.source_url,
  source_name: r.sources?.name ?? new URL(r.source_url).hostname.replace(/^www\./, ""),
  author_name: r.profiles?.display_name ?? "Unknown",
  by_ai: r.profiles?.role === "ai_reporter",
  published_at: r.published_at,
  score: r.score,
  topic: r.topic,
  checked_by: r.checked_by,
  figure: r.figures[0] ?? null,
});

export type ListOptions = {
  topic?: string;
  forecasts?: boolean;
  /** "top" = most upvoted first, leaving out stories without upvotes. */
  sort?: "new" | "top";
  limit?: number;
  offset?: number;
};

// The database only shows live stories: 24 hours from approval, or up to 7 days for the three
// most upvoted (0009_story_lifetime.sql).
// These read as a signed-out visitor, so the results are the same for everyone and hold nothing private.

export async function listStories({ topic, forecasts, sort = "new", limit = 20, offset = 0 }: ListOptions = {}): Promise<Story[]> {
  if (!supabaseConfigured) {
    return sampleStories
      .filter((s) => (!topic || s.topic === topic) && (!forecasts || s.figure?.is_prediction))
      .slice(offset, offset + limit);
  }
  await connection();
  let query = createPublicClient().from("stories").select(STORY_SELECT).eq("status", "published");
  if (topic) query = query.eq("topic", topic);
  if (forecasts) query = query.eq("is_forecast", true);
  if (sort === "top") {
    query = query.gt("score", 0).order("score", { ascending: false });
  }
  const { data, error } = await query.order("published_at", { ascending: false }).range(offset, offset + limit - 1);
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
  const { data: hits, error } = await db.rpc("search_stories", { p_query: text, p_limit: limit, p_offset: offset });
  if (error) throw new Error(`Search failed: ${error.message}`);
  const ids = (hits as { id: number }[]).map((h) => h.id);
  if (!ids.length) return [];
  const { data, error: loadError } = await db.from("stories").select(STORY_SELECT).in("id", ids);
  if (loadError) throw new Error(`Search failed: ${loadError.message}`);
  return (data as unknown as Row[]).map(toStory).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

/** cache(): the page and its metadata ask for the same story, but it is read once. */
export const getStory = cache(async (id: number): Promise<Story | null> => {
  if (!supabaseConfigured) return sampleStories.find((s) => s.id === id) ?? null;
  await connection();
  const { data, error } = await createPublicClient()
    .from("stories")
    .select(STORY_SELECT)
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
