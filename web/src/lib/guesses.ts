import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import type { Guess, PastGuess } from "./guess";
import { missing } from "./stories";
import { createPublicClient } from "./supabase/public";
import { supabaseConfigured } from "./supabase/config";

/** Nothing until 0017 has run, so the rest of the page still works. */
async function read<T>(name: string, args: Record<string, unknown> = {}): Promise<T | null> {
  if (!supabaseConfigured) return null;
  await connection();
  const { data, error } = await createPublicClient().rpc(name, args);
  if (missing(error)) return null;
  if (error) throw new Error(`Failed to load the question: ${error.message}`);
  return data as T | null;
}

/** The question that is on now. `story` is for keeping its headline off the same page, and must never be sent to the reader. */
export const currentGuess = cache(async (): Promise<{ guess: Guess; story: number } | null> => {
  const found = await read<Guess & { story_id: number }>("current_guess");
  if (!found) return null;
  const { story_id: story, ...guess } = found;
  return { guess, story };
});

export const getGuess = cache((id: number) => read<Guess>("guess_question", { p_id: id }));

/** Earlier questions with enough guesses, newest first, with their answers. */
export const pastGuesses = async (limit = 10): Promise<PastGuess[]> => (await read<PastGuess[]>("past_guesses", { p_limit: limit })) ?? [];
