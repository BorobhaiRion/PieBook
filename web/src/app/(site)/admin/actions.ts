"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const ROLES = ["reader", "reporter", "ai_reporter", "admin"] as const;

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

export async function reviewStory(form: FormData) {
  await requireAdmin();
  const id = Number(form.get("id"));
  if (!Number.isInteger(id)) throw new Error("Bad story id");

  const supabase = await createClient();
  const { error } = await supabase.rpc("review_story", {
    p_story: id,
    p_publish: form.get("decision") === "publish",
    p_note: String(form.get("note") ?? ""),
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
  revalidatePath("/");
}
