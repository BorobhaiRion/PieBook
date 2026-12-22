import { cache } from "react";
import { connection } from "next/server";
import { getCurrentUser } from "./auth";
import { missing, toStory, type Row } from "./stories";
import { createPublicClient } from "./supabase/public";
import { createClient } from "./supabase/server";
import { supabaseConfigured } from "./supabase/config";
import type { Story, WriterPage } from "./types";

export const WALL_SIZE = 12;
export const isHandle = (text: string) => /^[a-z0-9-]{2,48}$/.test(text);

/** A public page, as this reader sees it: whether they follow the writer is part of it. */
export const getWriter = cache(async (handle: string): Promise<WriterPage | null> => {
  if (!supabaseConfigured || !isHandle(handle)) return null;
  // Someone with an old or broken sign-in still gets the page, as a visitor.
  const db = (await getCurrentUser()) ? await createClient() : createPublicClient();
  await connection();
  const { data, error } = await db.rpc("writer", { p_handle: handle });
  if (missing(error)) return null;
  if (error) throw new Error(`Failed to load writer: ${error.message}`);
  // "models" arrived with 0012. Before that, only column writers have pages.
  return data && { is_ai: false, is_reporter: false, is_columnist: true, stories: 0, columns: 0, models: [], ...data };
});

/** Everything a writer has published, newest first, ended stories too. */
export async function writerStories(handle: string, limit: number, offset = 0): Promise<Story[]> {
  await connection();
  const { data, error } = await createPublicClient().rpc("writer_stories", { p_handle: handle, p_limit: limit, p_offset: offset });
  if (missing(error)) return [];
  if (error) throw new Error(`Failed to load stories: ${error.message}`);
  return (data as Row[]).map(toStory);
}

export async function followedStories(limit: number, offset = 0): Promise<Story[]> {
  const { data, error } = await (await createClient()).rpc("followed_stories", { p_limit: limit, p_offset: offset });
  if (missing(error)) return [];
  if (error) throw new Error(`Failed to load stories: ${error.message}`);
  return (data as Row[]).map(toStory);
}

export async function followedWriters(): Promise<{ handle: string; name: string; is_ai: boolean }[]> {
  const { data, error } = await (await createClient()).rpc("followed_writers");
  if (missing(error)) return [];
  if (error) throw new Error(`Failed to load writers: ${error.message}`);
  return data;
}

export async function writerAddresses(): Promise<string[]> {
  if (!supabaseConfigured) return [];
  await connection();
  const { data, error } = await createPublicClient().rpc("writer_addresses");
  if (missing(error)) return [];
  if (error) throw new Error(`Failed to load writers: ${error.message}`);
  return data;
}
