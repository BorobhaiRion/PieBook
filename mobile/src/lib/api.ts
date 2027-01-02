import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";

export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? "http://localhost:3000").replace(/\/+$/, "");

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** Null when sign-in isn't set up; the app is then read-only. */
export const supabase =
  url && key && typeof window !== "undefined"
    ? createClient(url, key, {
        auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
      })
    : null;

// Shapes returned by the website's /api routes (web/src/lib/types.ts, headlines.ts).
export type Story = {
  id: number;
  title: string;
  summary: string;
  source_url: string;
  source_name: string;
  author_name: string;
  author_handle: string | null;
  published_at: string;
  score: number;
  topic: string;
  by_ai: boolean;
  checked_by: "official-data" | "ai" | "editor" | null;
  prompt: string | null;
  sources: { url: string; label: string }[];
  figure: { kind: "time_series" | "direct_numbers" | "forecast" | "comparison"; is_prediction: boolean; chart_spec: { encoding?: { y?: { type?: string; field?: string } } }; data: Record<string, unknown>[] } | null;
  /** False once a story is in the archive, where voting has closed. */
  live: boolean;
  is_sample?: boolean;
};
export type TopNews = {
  total: number;
  headlines: { id: number; outlet: string; title: string; url: string; topic: string }[];
} | null;

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${WEB_URL}/api/${path}`);
  if (!res.ok) throw new Error(res.status === 404 ? "This story isn't available any more." : "PieBook couldn't load. Try again.");
  return res.json();
}

/** The website's sections (web/src/lib/topics.ts). */
export const SECTIONS = [
  ["", "Latest"], ["world", "World"], ["politics", "Politics"], ["conflict", "Conflict"], ["economy", "Economy"], ["climate", "Climate"],
  ["health", "Health"], ["science", "Science"], ["society", "Society"], ["sport", "Sport"], ["creative", "Creative"], ["digs", "Digs"], ["forecasts", "Forecasts"],
] as const;

export const FEED_PAGE = 20;
export const getFeed = (section = "", page = 1) =>
  get<Story[]>(`feed?page=${page}${section && `&topic=${section}`}`);
export const getStory = (id: string) => get<Story>(`stories/${encodeURIComponent(id)}`);
export const getTopNews = () => get<TopNews>("headlines");

// The stories in the list the reader came from, so a swipe can open the next one.
let order: number[] = [];
export const setStoryOrder = (ids: number[]) => { order = ids; };
/** The list around a story, or just the story when it was opened from a link. */
export const storiesAround = (id: number) => (order.includes(id) ? order : [id]);

/** How tall a story's figure is at this width, with its heading and source (web/src/lib/figure-image.ts and chart-theme.ts). */
export function figureHeight(figure: NonNullable<Story["figure"]>, width: number) {
  const [drawn, tallest] = width < 480 ? [320, 190] : [600, 240];
  const y = figure.chart_spec.encoding?.y;
  const rows = y?.type === "nominal" && y.field ? new Set(figure.data.map((d) => d[y.field!])).size : Infinity;
  const chart = Math.min(220, (Math.min(tallest, 70 + 40 * rows) * width) / drawn);
  return Math.ceil(chart) + 72; // room for a long measure or source
}

/** Loads data, and reloads on demand (pull to refresh, retry). */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await load());
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, loading, reload };
}

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

/** The viewer's own vote on a story: 1, -1 or 0. */
export async function getMyVote(storyId: number): Promise<number> {
  const { data, error } = await supabase!.from("votes").select("value").eq("story_id", storyId).limit(1);
  if (error) throw error;
  return data[0]?.value ?? 0;
}

export async function setMyVote(userId: string, storyId: number, value: number) {
  const votes = supabase!.from("votes");
  const { error } = value
    ? await votes.upsert({ user_id: userId, story_id: storyId, value })
    : await votes.delete().eq("user_id", userId).eq("story_id", storyId);
  if (error) throw error;
}
