"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Follow or unfollow. The database checks who is asking. */
export async function followWriter(form: FormData) {
  const handle = String(form.get("handle"));
  if (!/^[a-z0-9-]{1,60}$/.test(handle)) return;
  if (!(await getCurrentUser())) redirect(`/login?next=/columns/by/${handle}`);
  const { error } = await (await createClient()).rpc("follow_writer", { p_handle: handle, p_on: form.get("on") === "1" });
  if (error) throw new Error(error.message);
  revalidatePath(`/columns/by/${handle}`);
}
