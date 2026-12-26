"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { isWish, withWish } from "@/lib/apply";
import { cityOf } from "@/lib/forecast";

export type FormState = { error?: string; message?: string };

const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};

export async function updateDisplayName(_: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };

  const name = text(form, "display_name");
  if (name.length < 2 || name.length > 60) return { error: "Use 2–60 characters." };

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ display_name: name }).eq("id", user.id);
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  return { message: "Saved." };
}

/** The city whose weather the front page shows. Empty: the whole world. */
export async function saveCity(_: FormState, form: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) return { error: "Please sign in again." };
  const city = text(form, "city");
  if (city && !cityOf(city)) return { error: "Choose a city from the list." };
  const { error } = await (await createClient()).auth.updateUser({ data: { city } });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { message: "Saved." };
}

export async function savePage(_: FormState, form: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) return { error: "Please sign in again." };
  // The database checks the name, the address and that neither belongs to someone else.
  const { error } = await (await createClient()).rpc("save_my_page", { p_name: text(form, "name"), p_handle: text(form, "handle"), p_bio: text(form, "bio") });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { message: "Saved." };
}

export async function applyAsReporter(_: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  if (user.reporter_verified) return { error: "You are already a verified reporter." };

  const full_name = text(form, "full_name");
  const organization = text(form, "organization") || null;
  const portfolio_url = text(form, "portfolio_url") || null;
  const wish = text(form, "wish"), why = text(form, "statement");

  if (full_name.length < 2) return { error: "Enter your full name." };
  if (!isWish(wish)) return { error: "Choose what you want to write." };
  if (why.length < 20) return { error: "Tell us a bit more (at least 20 characters)." };
  if (portfolio_url && !/^https?:\/\//i.test(portfolio_url)) {
    return { error: "Portfolio link must start with http:// or https://" };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("reporter_applications").insert({
    user_id: user.id,
    full_name,
    organization,
    portfolio_url,
    statement: withWish(wish, why),
  });
  if (error) {
    return {
      error: error.code === "23505" ? "You already have an application under review." : error.message,
    };
  }

  revalidatePath("/account");
  return { message: "Application sent. An admin will review it." };
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) return { error: "Please sign in again." };
  const password = form.get("password");
  if (typeof password !== "string" || password.length < 8) return { error: "Use at least 8 characters." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  return error ? { error: error.message } : { message: "Password saved." };
}
