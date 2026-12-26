"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { isHandle } from "@/lib/writers";
import { createClient } from "@/lib/supabase/server";

const ROLES = ["reader", "reporter", "ai_reporter", "moderator", "admin"] as const;

// The database functions re-check admin rights; requireAdmin is a fast first gate.

export async function reviewApplication(_: { error?: string }, form: FormData): Promise<{ error?: string }> {
  await requireAdmin();
  const id = Number(form.get("id"));
  const decision = String(form.get("decision"));
  const note = String(form.get("note") ?? "").trim().slice(0, 1000) || null;
  if (!Number.isSafeInteger(id) || !["approve", "reject"].includes(decision)) return { error: "Choose what to do with it." };

  const { error } = await (await createClient()).rpc("review_reporter_application", { application_id: id, approve: decision === "approve", note });
  if (error) return { error: error.message };
  if (decision === "approve" && form.has("columns")) {
    const invited = await setColumnist(String(form.get("user_id")), true);
    if (invited.error) return { error: `Approved, but the invitation to write columns failed: ${invited.error}. Invite them under People.` };
  }
  revalidatePath("/", "layout");
  return {};
}

export async function setRole(target: string, role: string): Promise<{ error?: string }> {
  await requireAdmin();
  if (!ROLES.includes(role as (typeof ROLES)[number])) return { error: "Choose a role from the list." };
  const { error } = await (await createClient()).rpc("set_user_role", { target: String(target), new_role: role });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return {};
}

export async function setColumnist(target: string, on: boolean): Promise<{ error?: string }> {
  await requireAdmin();
  const { error } = await (await createClient()).rpc("set_columnist", { p_user: String(target), p_on: on === true });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return {};
}

export async function saveAiPage(_: { error?: string; message?: string }, form: FormData): Promise<{ error?: string; message?: string }> {
  await requireAdmin();
  const text = (k: string) => String(form.get(k) ?? "").trim();
  if (!isHandle(text("handle"))) return { error: "The page address can use a to z, 0 to 9 and hyphens." };
  const { error } = await (await createClient()).rpc("save_ai_page", {
    p_name: text("name"), p_handle: text("handle"), p_bio: text("bio").slice(0, 400), p_show_model: form.has("show_model"), p_show_provider: form.has("show_provider"),
  });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { message: "Saved." };
}
