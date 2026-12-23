import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import ActivityList from "@/components/ActivityList";
import { Numbers } from "@/components/Desk";
import { NotConfigured } from "@/components/NotConfigured";
import Portrait from "@/components/Portrait";
import { listActivity } from "@/lib/activity";
import { requireAdmin, type Role } from "@/lib/auth";
import { longDate } from "@/lib/dates";
import { STATUS_LABEL, type Work } from "@/lib/my-work";
import { ROLES } from "@/lib/roles";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getWriter } from "@/lib/writers";
import { ColumnControl, RoleControl } from "../PersonAccess";

export const metadata: Metadata = { title: "Person" };

const SHOWN = 8;

export default function PersonPage({ params }: PageProps<"/admin/people/[id]">) {
  if (!supabaseConfigured) return <NotConfigured what="Admin tools" />;
  return (
    <>
      <p className="mb-5 text-sm"><Link href="/admin/people" className="link">All people</Link></p>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Person params={params} /></Suspense>
    </>
  );
}

async function Person({ params }: Pick<PageProps<"/admin/people/[id]">, "params">) {
  const me = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) notFound();
  const supabase = await createClient();
  const [person, work, writers, applied, activity] = await Promise.all([
    supabase.from("profiles").select("id, display_name, role, reporter_verified, created_at, handle, bio").eq("id", id).maybeSingle(),
    supabase.from("stories").select("id, title, status, created_at").eq("author_id", id).order("created_at", { ascending: false }).limit(1000),
    supabase.rpc("active_columnists"),
    supabase.from("reporter_applications").select("id, status, created_at, review_note").eq("user_id", id).order("created_at", { ascending: false }).limit(5),
    listActivity({ person: id, limit: SHOWN }),
  ]);
  if (person.error) throw new Error(person.error.message);
  if (!person.data) notFound();
  const p = person.data as { id: string; display_name: string; role: Role; reporter_verified: boolean; created_at: string; handle: string | null; bio: string };
  const stories = (work.data ?? []) as Pick<Work, "id" | "title" | "status" | "created_at">[];
  const count = (status: Work["status"]) => stories.filter((s) => s.status === status).length;
  const columnist = ((writers.data as string[] | null) ?? []).includes(id);
  const writer = p.handle ? await getWriter(p.handle) : null;
  const ai = p.role === "ai_reporter";

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <Portrait name={p.display_name} share={stories.length ? count("published") / stories.length : 0} />
        <div className="min-w-0 flex-1 basis-52">
          <h1 className="text-3xl font-bold break-words sm:text-4xl">{p.display_name}</h1>
          <p className="mt-1 text-sm text-muted">{ROLES[p.role].label}{columnist && ", column writer"}. Joined {longDate(p.created_at)}.</p>
        </div>
        {writer && <Link href={`/by/${p.handle}`} className="btn-quiet">See public page</Link>}
      </header>

      <section className="panel">
        <h2 className="text-2xl font-bold">Access</h2>
        <div className="mt-3 divide-y divide-rule">
          <Setting title="Role" about={p.id === me.id ? "This is you. Only another admin can change your role." : ROLES[p.role].can}>
            {p.id === me.id ? <p className="text-sm font-medium">{ROLES[p.role].label}</p> : <RoleControl key={p.role} id={p.id} name={p.display_name} role={p.role} />}
          </Setting>
          {!ai && (
            <Setting title="Columns" about={columnist ? "They can send in one column a week. A moderator approves each one." : "Not invited. Inviting lets them send in one column a week, whatever their role."}>
              <ColumnControl id={p.id} name={p.display_name} on={columnist} />
            </Setting>
          )}
          {ai && <Setting title="Name and page" about="What readers see, and whether its model is shown."><Link href="/admin/ai" className="btn-quiet">AI reporter</Link></Setting>}
        </div>
      </section>

      {stories.length > 0 && (
        <>
          <section aria-label="Their numbers">
            <Numbers items={[
              { label: "Stories sent in", value: stories.length === 1000 ? "1,000+" : stories.length }, { label: "Published", value: count("published") },
              { label: "Being fixed", value: count("changes_requested") }, { label: "Not published", value: count("rejected") },
            ]} />
          </section>
          <section className="panel">
            <h2 className="text-2xl font-bold">Latest stories</h2>
            <ul className="mt-3 divide-y divide-rule text-sm">
              {stories.slice(0, SHOWN).map((s) => (
                <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-3">
                  {s.status === "published" ? <Link href={`/story/${s.id}`} className="min-w-0 flex-1 basis-64 font-medium hover:underline">{s.title}</Link>
                    : s.status === "pending_review" ? <Link href={`/moderate?story=${s.id}`} className="min-w-0 flex-1 basis-64 font-medium hover:underline">{s.title}</Link>
                    : <span className="min-w-0 flex-1 basis-64 font-medium">{s.title}</span>}
                  <span className="text-muted">{s.status === "changes_requested" ? "Being fixed" : STATUS_LABEL[s.status]}, {longDate(s.created_at)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {!!applied.data?.length && (
        <section className="panel">
          <h2 className="text-2xl font-bold">Reporter applications</h2>
          <ul className="mt-3 divide-y divide-rule text-sm">
            {applied.data.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-6 py-3">
                <span>{longDate(a.created_at)}: {a.status === "pending" ? "waiting for an answer" : a.status}{a.review_note && `. ${a.review_note}`}</span>
                {a.status === "pending" && <Link href="/admin/applications" className="link">Review it</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!!activity?.length && (
        <section className="panel">
          <h2 className="text-2xl font-bold">What happened</h2>
          <p className="mt-1 text-sm text-muted">Decisions they made, and ones about them.</p>
          <div className="mt-2"><ActivityList items={activity} compact /></div>
        </section>
      )}
    </div>
  );
}

const Setting = ({ title, about, children }: { title: string; about: string; children: React.ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4">
    <div className="min-w-0 flex-1 basis-64"><h3 className="font-sans text-base font-semibold">{title}</h3><p className="mt-0.5 max-w-prose text-sm text-muted">{about}</p></div>
    <div>{children}</div>
  </div>
);
