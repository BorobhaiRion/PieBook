import "server-only";
import type { Role } from "./auth";
import { missing } from "./stories";
import { createClient } from "./supabase/server";

export type Activity = {
  id: number; at: string; item_id: number | null; title: string | null; note: string | null;
  action: "story_publish" | "story_changes" | "story_reject" | "column_publish" | "column_changes" | "column_reject"
    | "role" | "columns_on" | "columns_off" | "application_approve" | "application_reject" | "ai_page";
  detail: { taken_down?: boolean; outside?: boolean; from?: Role; to?: Role };
  /** Null when they have left, or when it was done outside the website. The numbers are only for admins. */
  actor: string | null; actor_id: string | null; person: string | null; person_id: string | null;
  /** Whether the story or column can be read now. */
  published: boolean;
};
export type Show = "all" | "reviews" | "stories" | "columns" | "people" | "ai";

/** Who decided what, newest first. Null until the database has 0016. The database decides what this person may see. */
export async function listActivity({ show = "all", mine = false, person, before, limit = 30 }: { show?: Show; mine?: boolean; person?: string; before?: number; limit?: number } = {}): Promise<Activity[] | null> {
  const { data, error } = await (await createClient()).rpc("activity_list", { p_show: show, p_mine: mine, p_person: person ?? null, p_before: before ?? null, p_limit: limit });
  if (missing(error)) return null;
  if (error) throw new Error(`Failed to load the history: ${error.message}`);
  return data;
}
