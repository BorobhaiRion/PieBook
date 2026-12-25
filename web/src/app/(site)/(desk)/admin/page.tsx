import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import ActivityList from "@/components/ActivityList";
import { Numbers, TodoList, type Todo } from "@/components/Desk";
import { NotConfigured } from "@/components/NotConfigured";
import { listActivity } from "@/lib/activity";
import { aiStatus } from "@/lib/ai-status";
import { requireAdmin, type Role } from "@/lib/auth";
import { newsTime } from "@/lib/dates";
import { deskCounts } from "@/lib/desk";
import { ROLES } from "@/lib/roles";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin overview" };

const HOUR = 3600_000;
/** Read once for each request, so every wait on the page counts from the same moment. */
const clock = async () => { await connection(); return Date.now(); };
const wait = (ms: number) => { const h = Math.floor(ms / HOUR); return h < 1 ? "Under 1 h" : h < 48 ? `${h} h` : `${Math.floor(h / 24)} days`; };

export default function AdminPage() {
  if (!supabaseConfigured) return <NotConfigured what="Admin tools" />;
  return (
    <>
      <h1 className="mb-8 text-4xl font-bold">Admin overview</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Overview /></Suspense>
    </>
  );
}

async function Overview() {
  const user = await requireAdmin();
  const now = await clock(), supabase = await createClient();
  const [counts, ai, oldest, published, visits, people, lately, usual] = await Promise.all([
    deskCounts(user),
    aiStatus(),
    supabase.from("stories").select("created_at").eq("status", "pending_review").order("created_at").limit(1),
    supabase.from("stories").select("id").eq("status", "published").gte("published_at", new Date(now - 7 * 24 * HOUR).toISOString()).limit(1000),
    supabase.rpc("reader_stats", { p_days: 14 }),
    supabase.from("profiles").select("id, display_name, role, created_at").neq("role", "ai_reporter").order("created_at", { ascending: false }).limit(5),
    listActivity({ limit: 5 }),
    // Hours. Null before the database has 0016, or when nothing was reviewed lately.
    supabase.rpc("usual_wait"),
  ]);
  const waited = oldest.data?.[0] ? now - Date.parse(oldest.data[0].created_at) : 0;
  // Visitor counts are newer than the rest. Without them the page still works.
  const days = (visits.data?.days ?? []) as { visits: number }[];
  const sum = (part: typeof days) => part.reduce((n, d) => n + Number(d.visits), 0);
  const thisWeek = sum(days.slice(-7)), lastWeek = sum(days.slice(0, -7));
  const change = lastWeek ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : null;

  const todo: Todo[] = [
    ...(counts.asks ? [{ key: "asks", text: counts.asks === 1 ? "A moderator asks for your permission" : `Moderators ask for your permission ${counts.asks} times`, note: counts.asks === 1 ? "This question for the AI can go over your free tier limit." : "These questions for the AI can go over your free tier limit.", href: "/moderate/prompts#permission", action: "Decide" }] : []),
    ...(counts.applications ? [{ key: "people", text: counts.applications === 1 ? "1 person wants to become a reporter" : `${counts.applications} people want to become reporters`, href: "/admin/applications", action: "Review" }] : []),
    ...(counts.review ? [{ key: "stories", text: `${counts.review > 99 ? "Over 99 stories wait" : counts.review === 1 ? "1 story waits" : `${counts.review} stories wait`} for a decision`, note: waited > 24 * HOUR ? `The oldest has waited ${wait(waited)}.` : null, href: "/moderate", action: "Review" }] : []),
    ...(counts.columns ? [{ key: "columns", text: `${counts.columns === 1 ? "1 column waits" : `${counts.columns} columns wait`} for a decision`, href: "/moderate/columns", action: "Review" }] : []),
    ...(ai?.problem ? [{ key: "ai", text: ai.problem, note: ai.last?.stats.errors?.[0], href: "/admin/ai", action: "Look" }] : []),
    ...(ai?.share && ai.share >= 0.9 ? [{ key: "tokens", text: ai.share >= 1 ? "The AI has used up this month's allowance" : "The AI is close to this month's allowance", href: "/admin/ai", action: "Look" }] : []),
  ];

  return (
    <div className="flex flex-col gap-10">
      <section className="panel">
        <h2 className="text-2xl font-bold">{todo.length ? "What needs you" : "Nothing needs you right now"}</h2>
        {todo.length ? <TodoList items={todo} /> : <p className="mt-2 text-sm text-muted">Applications, waiting stories and problems with the AI reporter show up here.</p>}
      </section>

      <section aria-label="The last 7 days">
        <Numbers items={[
          { label: "Visits in 7 days", value: thisWeek, note: change === null ? undefined : change === 0 ? "Same as the 7 days before" : `${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} than the 7 days before` },
          { label: "Stories published in 7 days", value: published.data?.length ?? 0 },
          { label: "Longest wait for review", value: counts.review ? wait(waited) : "None", note: typeof usual.data === "number" ? `Usually ${wait(usual.data * HOUR).toLowerCase()}` : undefined },
          { label: "AI allowance used this month", value: ai?.share != null ? `${Math.round(ai.share * 100)}%` : "Not set" },
        ]} />
      </section>

      {!!lately?.length && (
        <section className="panel">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-2xl font-bold">Lately</h2><Link href="/admin/log" className="link text-sm">See the activity log</Link>
          </div>
          <div className="mt-2"><ActivityList items={lately} now={now} compact /></div>
        </section>
      )}

      <section className="panel">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-2xl font-bold">New people</h2><Link href="/admin/people" className="link text-sm">See everyone</Link>
        </div>
        <ul className="mt-3 divide-y divide-rule text-sm">
          {(people.data as { id: string; display_name: string; role: Role; created_at: string }[] | null)?.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-4">
              <Link href={`/admin/people/${p.id}`} className="flex min-h-11 min-w-0 items-center font-medium hover:underline"><span className="truncate">{p.display_name}</span></Link>
              <span className="shrink-0 text-muted">{ROLES[p.role].label}, joined {newsTime(p.created_at, now).toLowerCase()}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
