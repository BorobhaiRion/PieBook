import { cache } from "react";
import { connection } from "next/server";
import { missing, siteName } from "./stories";
import { createPublicClient } from "./supabase/public";
import { createClient } from "./supabase/server";
import { supabaseConfigured } from "./supabase/config";
import type { Column, Story } from "./types";

type ListOptions = { handle?: string; limit?: number; offset?: number };

/** Published columns, newest first. They don't end after a day the way stories do. */
export async function listColumns({ handle, limit = 20, offset = 0 }: ListOptions = {}): Promise<Column[]> {
  if (!supabaseConfigured) return [];
  await connection();
  const { data, error } = await createPublicClient().rpc("published_columns", { p_handle: handle ?? null, p_limit: limit, p_offset: offset });
  if (missing(error)) return [];
  if (error) throw new Error(`Failed to load columns: ${error.message}`);
  return data;
}

/** Columns by writers the signed-in reader follows. */
export async function listFollowed(limit = 20, offset = 0): Promise<Column[]> {
  const { data, error } = await (await createClient()).rpc("published_columns", { p_following: true, p_limit: limit, p_offset: offset });
  if (error) throw new Error(`Failed to load columns: ${error.message}`);
  return data;
}

export const getColumn = cache(async (id: number): Promise<Column | null> => {
  if (!supabaseConfigured) return null;
  await connection();
  const { data, error } = await createPublicClient().rpc("published_column", { p_column: id });
  if (missing(error)) return null;
  if (error) throw new Error(`Failed to load column: ${error.message}`);
  return data;
});

/** Every published column's number and date, for the sitemap. */
export async function columnAddresses(): Promise<{ id: number; published_at: string }[]> {
  if (!supabaseConfigured) return [];
  await connection();
  const { data, error } = await createPublicClient().rpc("column_addresses");
  if (missing(error)) return listColumns({ limit: 50 });
  if (error) throw new Error(`Failed to load columns: ${error.message}`);
  return data;
}

/** The parts a column shares with a story, so figures and share cards treat both alike. */
export const asStory = (c: Column): Story => ({
  id: c.id, title: c.title, summary: c.intro, source_url: c.source_url ?? "", source_name: c.source_url ? siteName(c.source_url) : "",
  author_name: c.writer.name, author_handle: c.writer.handle, published_at: c.published_at, revision: c.revision, score: 0, topic: `Column by ${c.writer.name}`,
  by_ai: false, checked_by: "editor", prompt: null, sources: [], figure: c.figure, live: true,
});

/** The opening words. The database cuts them at 260 letters, so the last word may be half and is left out. */
export const introOf = ({ intro }: Pick<Column, "intro">) => (intro.length < 260 ? intro : `${intro.replace(/[\s.,;:]+\S*$/, "")}…`);
