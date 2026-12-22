"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ReviewState = { error?: string; done?: string };

const DONE = {
  publish: "Published.",
  changes: "Sent back with your feedback.",
  reject: "Rejected. The writer can see why.",
};

/** The database re-checks who is asking, the feedback, and that this is still the latest version. */
export async function reviewStory(_: ReviewState, form: FormData): Promise<ReviewState> {
  await requireStaff();
  const id = Number(form.get("id"));
  const decision = String(form.get("decision"));
  if (!Number.isSafeInteger(id) || !Object.hasOwn(DONE, decision)) return { error: "Choose what to do with it." };

  const supabase = await createClient();
  const column = form.get("kind") === "column";
  const { error } = await supabase.rpc(column ? "review_column" : "review_story", {
    ...(column ? { p_column: id } : { p_story: id }),
    p_decision: decision,
    p_feedback: String(form.get("feedback") ?? ""),
    p_revision: Number(form.get("revision")) || null,
  });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { done: DONE[decision as keyof typeof DONE] };
}
