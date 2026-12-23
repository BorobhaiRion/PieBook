import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { isStaff, requireUser, type CurrentUser } from "@/lib/auth";
import { longDate } from "@/lib/dates";
import { deskCounts } from "@/lib/desk";
import { cityOf } from "@/lib/forecast";
import { myWork } from "@/lib/my-work";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { followedWriters, getWriter } from "@/lib/writers";
import { ReporterApplicationForm } from "./forms";
import { fixLink } from "./work/WorkList";

export const metadata: Metadata = { title: "Your account" };

const ROLE_LABEL = {
  reader: "Reader",
  reporter: "Reporter",
  ai_reporter: "AI reporter",
  moderator: "Moderator",
  admin: "Admin",
} as const;

const FIXES_SHOWN = 5;
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

export default function AccountPage() {
  if (!supabaseConfigured) return <NotConfigured what="Accounts" />;
  return <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Overview /></Suspense>;
}

async function Overview() {
  const user = await requireUser("/account");
  const [mine, waiting, following] = await Promise.all([myWork(user), deskCounts(user), followedWriters()]);
  const publishes = mine.reports || mine.columnist;
  const writer = mine.page?.public ? await getWriter(mine.page.handle) : null;
  const published = mine.work.filter((w) => w.status === "published").length;
  const toFix = mine.work.filter((w) => w.status === "changes_requested");

  const todo: { key: string; text: string; note?: string | null; href: string; action: string }[] = [
    ...toFix.slice(0, FIXES_SHOWN).map((w) => ({ key: `${w.kind}${w.id}`, text: w.title, note: w.feedback && `Moderator: ${w.feedback}`, href: fixLink(w), action: "Fix it" })),
    ...(toFix.length > FIXES_SHOWN ? [{ key: "more", text: `${toFix.length - FIXES_SHOWN} more of yours need changes`, href: "/account/work", action: "See them" }] : []),
    ...(waiting.applications ? [{ key: "people", text: `${waiting.applications === 1 ? "1 person wants" : `${waiting.applications} people want`} to become a reporter`, href: "/admin", action: "Review" }] : []),
    ...(waiting.review ? [{ key: "stories", text: `${waiting.review > 99 ? "Over 99 stories are" : waiting.review === 1 ? "1 story is" : `${waiting.review} stories are`} waiting for a decision`, href: "/moderate", action: "Review" }] : []),
    ...(waiting.columns ? [{ key: "columns", text: `${waiting.columns === 1 ? "1 column is" : `${waiting.columns} columns are`} waiting for a decision`, href: "/moderate/columns", action: "Review" }] : []),
  ];

  const numbers = [
    ...(mine.reports ? [["Stories published", writer?.stories ?? 0]] : []),
    ...(mine.columnist ? [["Columns published", writer?.columns ?? 0]] : []),
    ["Waiting for a moderator", mine.work.filter((w) => w.status === "pending_review").length],
    ["Followers", writer?.followers ?? 0],
  ] as [string, number][];

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <Portrait name={user.display_name} share={mine.work.length ? published / mine.work.length : 0} />
        <div className="min-w-0 flex-1 basis-52">
          <h1 className="text-3xl font-bold break-words sm:text-4xl">{user.display_name}</h1>
          <p className="mt-1 text-sm text-muted">
            {ROLE_LABEL[user.role]}{user.reporter_verified && user.role !== "admin" && ", verified"}{mine.columnist && ", column writer"}
          </p>
        </div>
        {mine.page?.public && <Link href={`/by/${mine.page.handle}`} className="btn-quiet">See your public page</Link>}
      </header>

      {publishes && (
        <section aria-label="Your numbers">
          <dl className="grid grid-cols-2 gap-x-8 gap-y-6 xl:grid-cols-4">
            {numbers.map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse justify-end border-t-2 border-ink pt-3">
                <dt className="text-sm text-muted">{label}</dt><dd className="font-serif text-4xl font-bold tabular-nums">{value.toLocaleString("en-GB")}</dd>
              </div>
            ))}
          </dl>
          {mine.work.length > 0 && <p className="mt-4 text-sm text-muted">The ring around your initials fills with the share of your latest work that is published: {published} of {mine.work.length}.</p>}
        </section>
      )}

      {(publishes || isStaff(user)) && (
        <section className="panel">
          <h2 className="text-2xl font-bold">{todo.length ? "What needs you" : "Nothing needs you right now"}</h2>
          {todo.length ? (
            <ul className="mt-3 divide-y divide-rule">
              {todo.map((t, i) => (
                <li key={t.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3.5">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="font-medium">{t.text}</p>
                    {t.note && <p className="mt-1 line-clamp-3 max-w-prose text-sm text-muted">{t.note}</p>}
                  </div>
                  <Link href={t.href} aria-label={`${t.action}: ${t.text}`} className={i ? "btn-quiet" : "btn"}>{t.action}</Link>
                </li>
              ))}
            </ul>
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

/** Initials inside a ring that is a pie of their own work: the filled part is published. The page says so in words too. */
function Portrait({ name, share }: { name: string; share: number }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((w) => [...w][0] ?? "").join("").toUpperCase();
  return (
    <svg viewBox="0 0 80 80" aria-hidden className="size-20 shrink-0">
      <circle cx="40" cy="40" r="36" fill="none" strokeWidth="6" className="stroke-rule" />
      {share > 0 && <circle cx="40" cy="40" r="36" fill="none" strokeWidth="6" pathLength="100" strokeDasharray={`${share * 100} 100`} transform="rotate(-90 40 40)" className="stroke-brand" />}
      <circle cx="40" cy="40" r="29" className="fill-ink" />
      <text x="40" y="41" textAnchor="middle" dominantBaseline="central" fontSize="24" className="fill-white font-serif font-bold">{initials}</text>
    </svg>
  );
}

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
      <h2 className="mb-1 text-2xl font-bold">Become a reporter</h2>
      <p className="mb-5 max-w-prose text-sm text-muted">
        Verified reporters submit figures, and a moderator approves each one. An admin checks every application.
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
