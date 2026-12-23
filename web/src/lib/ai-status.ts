import "server-only";
import { cache } from "react";
import { aiConfig } from "./ai";
import { requireAdmin } from "./auth";
import { createAdminClient } from "./supabase/admin";

export type Run = { id: number; kind: "stories" | "headlines" | "revisions" | "creative"; started_at: string; finished_at: string | null; ok: boolean | null; stats: { errors?: string[] } };

export const RUN_LABEL: Record<Run["kind"], string> = {
  stories: "Looked for new stories", headlines: "Refreshed headlines", revisions: "Fixed stories sent back", creative: "Answered a question",
};
const DAY = 24 * 3600_000;

/** How the AI reporter has been doing. The tables are for the server only, so this checks for itself that an admin asks. */
export const aiStatus = cache(async () => {
  await requireAdmin();
  const db = createAdminClient();
  if (!db) return null;
  const [runs, tokens] = await Promise.all([
    db.from("pipeline_runs").select("id, kind, started_at, finished_at, ok, stats").order("started_at", { ascending: false }).limit(40),
    db.rpc("ai_tokens_this_month"),
  ]);
  if (runs.error ?? tokens.error) return null;
  const list = runs.data as Run[];
  const last = list.find((r) => r.kind === "stories");
  const limit = aiConfig()?.monthlyTokens ?? null, used = Number(tokens.data);
  // Stories are looked for once a day. A day and a half without a good run means something is stuck.
  const problem = !last ? null
    : last.ok === false ? "The AI reporter's last search for stories failed"
    : Date.now() - Date.parse(last.started_at) > 1.5 * DAY ? "The AI reporter hasn't looked for stories since yesterday"
    : null;
  return { runs: list, last, problem, used, limit, share: limit ? used / limit : null };
});
