import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/config";
import { NotConfigured } from "@/components/NotConfigured";
import AiPageForm, { type AiPage } from "./AiPageForm";
import { reviewApplication, setColumnist, setRole } from "./actions";

export const metadata: Metadata = { title: "Admin" };

const card = "panel";

export default function AdminPage() {
  if (!supabaseConfigured) return <NotConfigured what="Admin tools" />;
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Admin />
    </Suspense>
  );
}

async function Admin() {
  const me = await requireAdmin();
  const supabase = await createClient();

  const [{ data: applications }, { data: users }, { data: writers }, { data: ai }] = await Promise.all([
    supabase
      .from("reporter_applications")
      .select("id, user_id, full_name, organization, portfolio_url, statement, created_at, profiles!reporter_applications_user_id_fkey ( display_name )")
      .eq("status", "pending")
      .order("created_at"),
    supabase
      .from("profiles")
      .select("id, display_name, role, reporter_verified, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("active_columnists"),
    supabase.rpc("ai_page_settings"),
  ]);
  const columnists = new Set(writers as string[] | null);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-4xl font-bold">Admin</h1>
        <Link href="/admin/readers" className="link">Visitors</Link>
      </div>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold">
          Reporter applications{" "}
          <span className="text-sm font-normal text-muted">({applications?.length ?? 0} pending)</span>
        </h2>
        {!applications?.length && <p className="text-sm text-muted">Nothing to review.</p>}
        {applications?.map((a) => {
          const profile = a.profiles as unknown as { display_name: string } | null;
          return (
            <div key={a.id} className={card}>
              <p className="font-semibold">
                {a.full_name}{" "}
                <span className="font-normal text-muted">({profile?.display_name})</span>
              </p>
              <p className="text-xs text-muted">
                Applied {new Date(a.created_at).toLocaleDateString("en-GB")}
                {a.organization && ` · ${a.organization}`}
              </p>
              {a.portfolio_url && (
                <a
                  href={a.portfolio_url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-sm link"
                >
                  {a.portfolio_url}
                </a>
              )}
              <p className="mt-2 whitespace-pre-wrap text-sm text-neutral-700">{a.statement}</p>
              <form action={reviewApplication} className="mt-3 flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={a.id} />
                <input
                  name="note"
                  aria-label="Note to applicant"
                  placeholder="Note to applicant (optional)"
                  className="field w-auto min-w-0 flex-1"
                />
                <button
                  name="decision"
                  value="approve"
                  className="btn"
                >
                  Approve
                </button>
                <button
                  name="decision"
                  value="reject"
                  className="btn-quiet text-red-800"
                >
                  Reject
                </button>
              </form>
            </div>
          );
        })}
      </section>

      {ai && (
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-bold">The AI reporter&apos;s page</h2>
          <AiPageForm page={ai as AiPage} />
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold">Users</h2>
        <p className="-mt-2 max-w-prose text-sm text-muted">
          Moderators approve stories and send them back with feedback. They can&apos;t write stories, change roles or see reporter applications.
          Inviting someone to write lets them send in one column a week, whatever their role. A moderator approves each one.
        </p>
        <div className={`${card} overflow-x-auto p-0`}>
          <table className="w-full text-sm">
            <thead className="bg-wash text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">Joined</th>
                <th className="px-4 py-2">Role</th>
                <th className="px-4 py-2">Columns</th>
              </tr>
            </thead>
            <tbody>
              {users?.map((u) => (
                <tr key={u.id} className="border-t border-rule">
                  <td className="px-4 py-2">
                    {u.display_name}
                    {u.reporter_verified && <span className="ml-1 text-green-700">✓</span>}
                  </td>
                  <td className="px-4 py-2 text-muted">
                    {new Date(u.created_at).toLocaleDateString("en-GB")}
                  </td>
                  <td className="px-4 py-2">
                    {u.id === me.id ? (
                      <span className="text-muted">admin (you)</span>
                    ) : (
                      <form action={setRole} className="flex gap-2">
                        <input type="hidden" name="user_id" value={u.id} />
                        <select name="role" aria-label={`Role for ${u.display_name}`} defaultValue={u.role} className="rounded border border-neutral-400 px-2 py-1">
                          <option value="reader">Reader</option>
                          <option value="reporter">Reporter</option>
                          <option value="ai_reporter">AI reporter</option>
                          <option value="moderator">Moderator</option>
                          <option value="admin">Admin</option>
                        </select>
                        <button className="rounded border border-neutral-400 px-2 py-1 hover:bg-wash">
                          Set
                        </button>
                      </form>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {u.role !== "ai_reporter" && (
                      <form action={setColumnist}>
                        <input type="hidden" name="user_id" value={u.id} />
                        <button name="on" value={columnists.has(u.id) ? "0" : "1"} aria-label={`${columnists.has(u.id) ? "Stop columns by" : "Invite to write columns:"} ${u.display_name}`}
                          className="rounded border border-neutral-400 px-2 py-1 hover:bg-wash">{columnists.has(u.id) ? "Stop" : "Invite"}</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
