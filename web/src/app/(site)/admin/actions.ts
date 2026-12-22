"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { isHandle } from "@/lib/writers";
import { createClient } from "@/lib/supabase/server";

const ROLES = ["reader", "reporter", "ai_reporter", "moderator", "admin"] as const;

// The database functions re-check admin rights; requireAdmin is a fast first gate.

export async function reviewApplication(form: FormData) {
  await requireAdmin();
  const id = Number(form.get("id"));
  const approve = form.get("decision") === "approve";
  const note = String(form.get("note") ?? "").trim() || null;
  if (!Number.isInteger(id)) throw new Error("Bad application id");

  const supabase = await createClient();
  const { error } = await supabase.rpc("review_reporter_application", {
    application_id: id,
    approve,
    note,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function setRole(form: FormData) {
  await requireAdmin();
  const target = String(form.get("user_id") ?? "");
  const role = String(form.get("role") ?? "");
  if (!ROLES.includes(role as (typeof ROLES)[number])) throw new Error("Bad role");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_user_role", { target, new_role: role });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function setColumnist(form: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_columnist", { p_user: String(form.get("user_id") ?? ""), p_on: form.get("on") === "1" });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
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
