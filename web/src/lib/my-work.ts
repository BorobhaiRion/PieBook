import "server-only";
import { cache } from "react";
import { canReport, type CurrentUser } from "./auth";
import { createClient } from "./supabase/server";

/** In the order a writer needs them: what waits for them comes first. */
export const STATUS_LABEL = {
  changes_requested: "Needs your changes",
  pending_review: "Waiting for a moderator",
  draft: "Drafts",
  published: "Published",
  rejected: "Not published",
} as const;

export type Work = {
  kind: "story" | "column"; id: number; title: string; status: keyof typeof STATUS_LABEL; feedback: string | null; created_at: string;
  /** False once a story has moved to the archive. */
  live: boolean;
};
export type MyPage = { name: string; handle: string; bio: string; public: boolean };

/** What the signed-in person publishes, and their public page. Asked once, though the menu and the page both need it. */
export const myWork = cache(async (user: CurrentUser) => {
  const supabase = await createClient();
  const reports = canReport(user);
  const [stories, page, columnist] = await Promise.all([
    reports ? supabase.rpc("my_submissions") : { data: [], error: null },
    // Null for people who don't publish. They only have a name.
    supabase.rpc("my_page"),
    // Null for everyone who isn't an invited writer, and until the database has columns at all.
    supabase.rpc("my_columnist"),
  ]);
  if (stories.error) throw new Error(stories.error.message);
  const columns = columnist.data ? (await supabase.rpc("my_columns")).data ?? [] : [];
  return {
    reports,
    columnist: !!columnist.data,
    page: page.data as MyPage | null,
    work: [
      ...(stories.data as Omit<Work, "kind">[]).map((s) => ({ ...s, kind: "story" as const })),
      ...(columns as Omit<Work, "kind" | "live">[]).map((c) => ({ ...c, kind: "column" as const, live: true })),
    ] as Work[],
  };
});
