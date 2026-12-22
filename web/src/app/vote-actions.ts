"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/config";

/**
 * Cast, change or clear a vote. Sending the same value as the current vote clears it.
 * Returns the viewer's resulting vote.
 */
export async function castVote(storyId: number, value: 1 | -1): Promise<number> {
  if (!supabaseConfigured) throw new Error("Voting needs a database");
  if (!Number.isSafeInteger(storyId) || (value !== 1 && value !== -1)) {
    throw new Error("Bad vote");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in to vote");

  const { data: existing } = await supabase
    .from("votes")
    .select("value")
    .eq("user_id", user.id)
    .eq("story_id", storyId)
    .maybeSingle();

  let result: number;
  if (existing?.value === value) {
    const { error } = await supabase
      .from("votes")
      .delete()
      .eq("user_id", user.id)
      .eq("story_id", storyId);
    if (error) throw new Error(error.message);
    result = 0;
  } else {
    const { error } = await supabase
      .from("votes")
      .upsert({ user_id: user.id, story_id: storyId, value });
    if (error) throw new Error(error.message);
    result = value;
  }

  revalidatePath("/");
  revalidatePath(`/story/${storyId}`);
  return result;
}
