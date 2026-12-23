import { cache } from "react";
import { redirect } from "next/navigation";
import { cityOf } from "./forecast";
import { createClient } from "./supabase/server";
import { supabaseConfigured } from "./supabase/config";

export type Role = "reader" | "reporter" | "ai_reporter" | "moderator" | "admin";

export type CurrentUser = {
  id: string;
  email: string | null;
  display_name: string;
  role: Role;
  reporter_verified: boolean;
  /** The city whose weather they want to see. Null: the whole world. */
  city: string | null;
};

/** Moderators and admins review stories. Only admins manage people. */
export const isStaff = (u: CurrentUser | null) => u?.role === "moderator" || u?.role === "admin";

export const canReport = (u: CurrentUser | null) =>
  !!u?.reporter_verified && ["reporter", "ai_reporter", "admin"].includes(u.role);

/** The signed-in user with their profile, or null. Asked once per page, however many parts need it. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  if (!supabaseConfigured) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, role, reporter_verified")
    .eq("id", user.id)
    .maybeSingle();

  return {
    id: user.id,
    email: user.email ?? null,
    display_name: profile?.display_name ?? user.email ?? "Reader",
    role: (profile?.role as Role) ?? "reader",
    reporter_verified: profile?.reporter_verified ?? false,
    // Kept with the sign-in, so other readers can't see it. Checked, because people can write there themselves.
    city: cityOf(String(user.user_metadata?.city ?? ""))?.slug ?? null,
  };
});

export async function requireUser(next = "/account"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser("/admin");
  if (user.role !== "admin") redirect("/");
  return user;
}

export async function requireStaff(): Promise<CurrentUser> {
  const user = await requireUser("/moderate");
  if (!isStaff(user)) redirect("/");
  return user;
}
