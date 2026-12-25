"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { longDate } from "@/lib/dates";
import { missing } from "@/lib/stories";
import { createClient } from "@/lib/supabase/server";

export type PromptState = { error?: string; done?: string; /** Waits for an admin. */ asking?: string; /** An admin has to be sure: why, and the day it was about. */ confirm?: { reason: string; day: string } };
type Asked = { status: "waiting" | "asking" | "confirm"; day: string; reason: string | null };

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
  if (id) {
    const { error } = await supabase.rpc("update_creative", { p_id: id, p_prompt: prompt, p_day: day });
    if (error) return { error: error.message };
    revalidatePath("/moderate/prompts");
    return { done: "Saved." };
  }
  const { data, error } = await supabase.rpc("ask_creative", { p_prompt: prompt, p_day: day || null, p_sure: form.get("sure") === "yes" });
  if (missing(error)) { // before 0018 has run
    const old = await supabase.rpc("request_creative", { p_prompt: prompt, p_day: day || null });
    if (old.error) return { error: old.error.message };
    revalidatePath("/moderate/prompts");
    return { done: `Booked for ${longDate(String(old.data))}.` };
  }
  if (error) return { error: error.message };
  const asked = data as Asked;
  if (asked.status === "confirm") return { confirm: { reason: asked.reason ?? "", day: asked.day } };
  revalidatePath("/", "layout");
  if (asked.status === "asking") return { asking: `This could go over the site's free AI limit, so it waits for an admin's permission. ${asked.reason}` };
  return { done: `Booked for ${longDate(asked.day)}.` };
}

/** An admin allows or refuses a question that could go over the free limit. */
export async function decideQuestion(_: PromptState, form: FormData): Promise<PromptState> {
  await requireAdmin();
  const allow = form.get("decision") === "allow";
  const { data, error } = await (await createClient()).rpc("decide_creative", { p_id: Number(form.get("id")), p_allow: allow, p_note: String(form.get("note") ?? "") });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { done: allow ? `Allowed. The AI answers it on ${longDate(String(data))}.` : "Refused." };
}
