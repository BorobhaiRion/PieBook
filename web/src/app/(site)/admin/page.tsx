import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/config";
import { NotConfigured } from "@/components/NotConfigured";
import type { Figure } from "@/lib/types";
import Chart from "@/components/Chart";
import { reviewApplication, reviewStory, setRole } from "./actions";

export const metadata: Metadata = { title: "Admin" };

type QueueItem = Omit<Figure, "id"> & {
  id: number;
  title: string;
  summary: string;
  topic: string;
  source_url: string;
  source_trusted: boolean;
  source_excerpt: string | null;
  author_name: string;
  created_at: string;
  check_passed: boolean | null;
  check_reasons: string | null;
};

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

  const [{ data: applications }, { data: users }, { data: queue, error: queueError }] = await Promise.all([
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
    supabase.rpc("review_queue"),
  ]);
  if (queueError) throw new Error(queueError.message);
  const stories = queue as QueueItem[];

  return (
    <div className="flex flex-col gap-8">
      <h1 className="mb-6 text-4xl font-bold">Admin</h1>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold">
          Stories to review{" "}
          <span className="text-sm font-normal text-muted">({stories.length} waiting)</span>
        </h2>
        {!stories.length && <p className="text-sm text-muted">Nothing to review.</p>}
        {stories.map((s) => (
          <article key={s.id} className={`${card} grid gap-5 md:grid-cols-2`}>
            <div className="min-w-0">
              <h3 className="font-semibold">{s.title}</h3>
              <p className="text-xs text-muted">
                {s.topic} · {s.author_name} · {new Date(s.created_at).toLocaleDateString("en-GB")}
                {s.is_prediction && " · Includes a projection"}
              </p>
              <p className="mt-2 text-sm text-neutral-700">{s.summary}</p>
              <p className="mt-2 truncate text-sm">
                <a href={s.source_url} target="_blank" rel="noopener noreferrer nofollow" className="link">
                  {s.source_url}
                </a>
              </p>
              <p className="text-xs text-muted">{s.source_trusted ? "Trusted source" : "Source not on the trusted list"}</p>
              {s.source_excerpt && (
                <blockquote className="mt-2 max-h-40 overflow-y-auto border-l-2 border-neutral-400 pl-3 text-sm whitespace-pre-wrap text-muted">
                  {s.source_excerpt}
                </blockquote>
              )}
              {s.check_reasons && (
                <p className={`mt-3 rounded-sm p-3 text-sm ${s.check_passed ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-900"}`}>
                  Automatic check: {s.check_reasons}
                </p>
              )}
            </div>
            <div className="min-w-0">
              <Chart figure={s} height={240} label={s.title} />
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-muted">Data</summary>
                <pre className="max-h-40 overflow-auto text-xs">{s.data.map((d) => Object.values(d).join(", ")).join("\n")}</pre>
              </details>
            </div>
            <form action={reviewStory} className="flex flex-wrap items-center gap-2 md:col-span-2">
              <input type="hidden" name="id" value={s.id} />
              <input
                name="note"
                aria-label="Note to reporter"
                placeholder="Note to reporter (optional)"
                className="field w-auto min-w-0 flex-1"
              />
              <button name="decision" value="publish" className="btn">
                Publish
              </button>
              <button name="decision" value="reject" className="btn-quiet text-red-800">
                Reject
              </button>
            </form>
          </article>
        ))}
      </section>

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

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold">Users</h2>
        <div className={`${card} overflow-x-auto p-0`}>
          <table className="w-full text-sm">
            <thead className="bg-wash text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">Joined</th>
                <th className="px-4 py-2">Role</th>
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
                          <option value="admin">Admin</option>
                        </select>
                        <button className="rounded border border-neutral-400 px-2 py-1 hover:bg-wash">
                          Set
                        </button>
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
