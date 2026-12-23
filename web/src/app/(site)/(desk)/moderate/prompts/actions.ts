"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { longDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export type PromptState = { error?: string; done?: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Sends a new prompt, or changes or cancels one. The database keeps the limit and re-checks who is asking. */
export async function savePrompt(_: PromptState, form: FormData): Promise<PromptState> {
  await requireStaff();
  const prompt = String(form.get("prompt") ?? "").trim();
  const day = String(form.get("day") ?? "");
  const id = form.get("id") ? Number(form.get("id")) : null;
  if (id !== null && !Number.isSafeInteger(id)) return { error: "This prompt can't be found." };
  const supabase = await createClient();

  if (form.get("do") === "cancel") {
    const { error } = await supabase.rpc("cancel_creative", { p_id: id });
    if (error) return { error: error.message };
    revalidatePath("/moderate/prompts");
    return { done: "Cancelled." };
  }

  if (prompt.length < 15 || prompt.length > 500) return { error: "Write the question in 15 to 500 characters." };
  if (day && !DAY.test(day)) return { error: "Choose a day." };
  const { data, error } = id
    ? await supabase.rpc("update_creative", { p_id: id, p_prompt: prompt, p_day: day })
    : await supabase.rpc("request_creative", { p_prompt: prompt, p_day: day || null });
  if (error) return { error: error.message };
  revalidatePath("/moderate/prompts");
  return { done: id ? "Saved." : `Booked for ${longDate(String(data))}.` };
}
