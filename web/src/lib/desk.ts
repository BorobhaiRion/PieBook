import "server-only";
import { cache } from "react";
import { isStaff, type CurrentUser } from "./auth";
import { createClient } from "./supabase/server";

/** How much waits for moderators and admins. Only counted, because the menu shows it on every page. Stops at 100. */
export const deskCounts = cache(async (user: CurrentUser) => {
  const none = { review: 0, fixing: 0, columns: 0, applications: 0, asks: 0 };
  if (!isStaff(user)) return none;
  const supabase = await createClient();
  const stories = (status: string) => supabase.from("stories").select("id").eq("status", status).limit(100);
  const [review, fixing, columns, applications, asks] = await Promise.all([
    stories("pending_review"),
    stories("changes_requested"),
    supabase.rpc("column_queue").select("id"),
    user.role === "admin" ? supabase.from("reporter_applications").select("id").eq("status", "pending").limit(100) : { data: [] },
    user.role === "admin" ? supabase.rpc("creative_asking") : { data: 0 },
  ]);
  // A count that can't be read is left out. The page it leads to says what is wrong.
  const size = (r: { data: unknown }) => (Array.isArray(r.data) ? r.data.length : 0);
  return { review: size(review), fixing: size(fixing), columns: size(columns), applications: size(applications), asks: Number(asks.data) || 0 };
});
