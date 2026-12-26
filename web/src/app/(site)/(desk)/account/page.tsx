import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { Numbers, TodoList, type Todo } from "@/components/Desk";
import Portrait from "@/components/Portrait";
import { isStaff, requireUser, type CurrentUser } from "@/lib/auth";
import { longDate } from "@/lib/dates";
import { deskCounts } from "@/lib/desk";
import { cityOf } from "@/lib/forecast";
import { myWork } from "@/lib/my-work";
import { ROLES } from "@/lib/roles";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { followedWriters, getWriter } from "@/lib/writers";
import { ReporterApplicationForm } from "./forms";
import { fixLink } from "./work/WorkList";

export const metadata: Metadata = { title: "Your account" };

const FIXES_SHOWN = 5;
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

export default function AccountPage() {
  if (!supabaseConfigured) return <NotConfigured what="Accounts" />;
  return <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Overview /></Suspense>;
}

async function Overview() {
  const user = await requireUser("/account");
  const [mine, waiting, following, counted] = await Promise.all([myWork(user), deskCounts(user), followedWriters(), (await createClient()).rpc("my_numbers")]);
  // Null until the database has 0016.
  const own = counted.data as { score: number; decided: number; first_time: number } | null;
  const publishes = mine.reports || mine.columnist;
  const writer = mine.page?.public ? await getWriter(mine.page.handle) : null;
  const published = mine.work.filter((w) => w.status === "published").length;
  const toFix = mine.work.filter((w) => w.status === "changes_requested");

  const todo: Todo[] = [
    ...toFix.slice(0, FIXES_SHOWN).map((w) => ({ key: `${w.kind}${w.id}`, text: w.title, note: w.feedback && `Moderator: ${w.feedback}`, href: fixLink(w), action: "Fix it" })),
    ...(toFix.length > FIXES_SHOWN ? [{ key: "more", text: `${toFix.length - FIXES_SHOWN} more of yours need changes`, href: "/account/work", action: "See them" }] : []),
    ...(waiting.applications ? [{ key: "people", text: `${waiting.applications === 1 ? "1 person wants" : `${waiting.applications} people want`} to write for PieBook`, href: "/admin/applications", action: "Review" }] : []),
    ...(waiting.review ? [{ key: "stories", text: `${waiting.review > 99 ? "Over 99 stories are" : waiting.review === 1 ? "1 story is" : `${waiting.review} stories are`} waiting for a decision`, href: "/moderate", action: "Review" }] : []),
    ...(waiting.columns ? [{ key: "columns", text: `${waiting.columns === 1 ? "1 column is" : `${waiting.columns} columns are`} waiting for a decision`, href: "/moderate/columns", action: "Review" }] : []),
  ];

  const sent = (kind: "story" | "column") => {
    const n = mine.work.filter((w) => w.kind === kind && w.status === "pending_review").length;
    return n ? `${n} waiting for a moderator` : undefined;
  };
  const numbers = [
    ...(mine.reports ? [{ label: "Stories published", value: writer?.stories ?? 0, note: sent("story") }] : []),
    ...(mine.reports && own?.decided ? [
      { label: "Approved first time", value: `${Math.round((own.first_time / own.decided) * 100)}%`, note: `${own.first_time} of ${own.decided} reviewed` },
      { label: "Score from readers", value: own.score, note: "Upvotes minus downvotes" },
    ] : []),
    ...(mine.columnist ? [{ label: "Columns published", value: writer?.columns ?? 0, note: sent("column") }] : []),
    { label: "Followers", value: writer?.followers ?? 0 },
  ];

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <Portrait name={user.display_name} share={mine.work.length ? published / mine.work.length : 0} />
        <div className="min-w-0 flex-1 basis-52">
          <h1 className="text-3xl font-bold break-words sm:text-4xl">{user.display_name}</h1>
          <p className="mt-1 text-sm text-muted">
            {ROLES[user.role].label}{user.reporter_verified && user.role !== "admin" && ", verified"}{mine.columnist && ", column writer"}
          </p>
        </div>
        {mine.page?.public && <Link href={`/by/${mine.page.handle}`} className="btn-quiet">See your public page</Link>}
      </header>

      {publishes && (
        <section aria-label="Your numbers">
          <Numbers items={numbers} />
          {mine.work.length > 0 && <p className="mt-4 text-sm text-muted">The ring around your initials fills with the share of your latest work that is published: {published} of {mine.work.length}.</p>}
        </section>
      )}

      {(publishes || isStaff(user)) && (
        <section className="panel">
          <h2 className="text-2xl font-bold">{todo.length ? "What needs you" : "Nothing needs you right now"}</h2>
          {todo.length ? (
            <TodoList items={todo} />
          ) : (
            <p className="mt-2 text-sm text-muted">
              {mine.reports ? <>A good time to <Link href="/submit" className="link">submit a story</Link>.</> : "New work appears here as soon as it arrives."}
            </p>
          )}
        </section>
      )}

      <section className="panel">
        <h2 className="text-2xl font-bold">Your reading</h2>
        <ul className="mt-3 divide-y divide-rule text-sm">
          <Row text={following.length ? `You follow ${count(following.length, "writer")}` : "You don't follow anyone yet"} href="/following" action={following.length ? "See their newest work" : "How to follow"} />
          <Row text={user.city ? `Weather for ${cityOf(user.city)?.name}` : "No city chosen for the weather"} href="/account/settings#city" action={user.city ? "Change city" : "Choose a city"} />
        </ul>
      </section>

      {!user.reporter_verified && user.role === "reader" && <BecomeReporter user={user} />}
    </div>
  );
}

const Row = ({ text, href, action }: { text: string; href: string; action: string }) => (
  <li className="flex flex-wrap items-center justify-between gap-x-6">
    <span className="py-2.5">{text}</span><Link href={href} className="link flex min-h-10 items-center">{action}</Link>
  </li>
);

async function BecomeReporter({ user }: { user: CurrentUser }) {
  const { data } = await (await createClient())
    .from("reporter_applications")
    .select("id, status, review_note, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1);
  const latest = data?.[0];

  return (
    <section id="apply" className="panel">
      <h2 className="mb-1 text-2xl font-bold">Write for PieBook</h2>
      <p className="mb-5 max-w-prose text-sm text-muted">
        Reporters send in news figures. Column writers send in one longer piece a week, with a figure or in plain text. An admin reads every application, and a moderator or an admin approves everything before it appears. <Link href="/write-for-us" className="link">How it works</Link>
      </p>
      {latest?.status === "pending" ? (
        <p className="max-w-xl border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Your application from {longDate(latest.created_at)} is under review.
        </p>
      ) : (
        <div className="max-w-xl">
          {latest?.status === "rejected" && (
            <p className="mb-5 border-l-4 border-red-700 bg-red-50 px-4 py-3 text-sm text-red-900">
              Your last application was not approved{latest.review_note ? `: ${latest.review_note}` : "."} You can apply again.
            </p>
          )}
          <ReporterApplicationForm />
        </div>
      )}
    </section>
  );
}
