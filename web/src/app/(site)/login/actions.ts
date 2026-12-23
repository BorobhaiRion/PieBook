"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { cityOf } from "@/lib/forecast";
import { safeNext } from "@/lib/link";

export type AuthState = { error?: string; message?: string };

function field(form: FormData, name: string) {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}

async function siteOrigin() {
  const h = await headers();
  return h.get("origin") ?? `https://${h.get("host")}`;
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const email = field(form, "email");
  const password = field(form, "password");
  if (!email || !password) return { error: "Enter your email and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect(safeNext(form.get("next")));
}

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const email = field(form, "email");
  const password = field(form, "password");
  const displayName = field(form, "display_name");

  if (!email || !password || !displayName) return { error: "Fill in every field." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (displayName.length < 2 || displayName.length > 60) return { error: "Use 2 to 60 characters for your display name." };
  if (displayName.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").includes("piebook")) return { error: "That name is taken. Choose another." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName, city: cityOf(field(form, "city"))?.slug ?? "" },
      emailRedirectTo: `${await siteOrigin()}/auth/callback`,
    },
  });
  if (error) return { error: error.message };

  // Email confirmation on: no session yet.
  if (!data.session) {
    return { message: "Check your email for a confirmation link, then sign in." };
  }
  revalidatePath("/", "layout");
  // Back to the page they came from. Someone who came from none sees their new account.
  const next = safeNext(form.get("next"));
  redirect(next === "/" ? "/account" : next);
}

/** Sends a reset link. Answers the same either way, so nobody can test which emails have accounts. */
export async function requestReset(_: AuthState, form: FormData): Promise<AuthState> {
  const email = field(form, "email");
  if (!email) return { error: "Enter your email." };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteOrigin()}/auth/callback?next=/account/password`,
  });
  if (error?.status === 429) return { error: "Too many tries. Wait a few minutes and try again." };
  return { message: "If that email has an account, a reset link is on its way." };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
