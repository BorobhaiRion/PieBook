import { cacheLife } from "next/cache";
import { createPublicClient } from "./supabase/public";
import { supabaseConfigured } from "./supabase/config";
import type { Figure } from "./types";

export type Headline = {
  id: number;
  outlet: string;
  title: string;
  url: string;
  topic: string;
  published_at: string;
};

export type TopNewsData = { figure: Figure; headlines: Headline[]; total: number; outlets: number } | null;

/** What the big outlets are covering: topics counted in a figure, plus each outlet's latest headline. */
export async function getTopNews(): Promise<TopNewsData> {
  if (!supabaseConfigured) return null;
  return load();
}

/** Headlines change every 6 hours and are the same for everyone, so they are read at most once a minute. */
async function load(): Promise<TopNewsData> {
  "use cache";
  cacheLife("minutes");

  const { data, error } = await createPublicClient()
    .from("headlines")
    .select("id, outlet, title, url, topic, published_at")
    .order("published_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Failed to load headlines: ${error.message}`);
  const all = data as Headline[];
  if (all.length === 0) return null;

  // Count from the newest headline, not the clock, so a paused worker still shows two full days.
  const cutoff = Date.parse(all[0].published_at) - 48 * 3600_000;
  const recent = all.filter((h) => Date.parse(h.published_at) >= cutoff);

  const totals = new Map<string, number>();
  for (const h of recent) totals.set(h.topic, (totals.get(h.topic) ?? 0) + 1);
  const topics = [...totals].sort(
    ([a, x], [b, y]) => Number(a === "Other") - Number(b === "Other") || y - x,
  );

  const seen = new Set<string>();
  const latest = recent.filter((h) => !seen.has(h.outlet) && seen.add(h.outlet)).slice(0, 7);

  return {
    total: recent.length,
    outlets: new Set(recent.map((h) => h.outlet)).size,
    headlines: latest,
    figure: {
      id: 0,
      kind: "comparison",
      is_prediction: false,
      data: topics.map(([x, y]) => ({ x, y })),
      chart_spec: {
        encoding: {
          y: { field: "x", type: "nominal", title: null, sort: null },
          x: { field: "y", type: "quantitative", title: "Headlines", axis: null },
        },
        layer: [
          { mark: { type: "bar", tooltip: true } },
          { mark: { type: "text", align: "left", dx: 6 }, encoding: { text: { field: "y", type: "quantitative" } } },
        ],
      },
    },
  };
}
