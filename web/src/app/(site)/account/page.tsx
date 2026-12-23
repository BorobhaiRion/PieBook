import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { canReport, isStaff, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/config";
import { NotConfigured } from "@/components/NotConfigured";
import { signOut } from "../login/actions";
import { CityForm, DisplayNameForm, PageForm, ReporterApplicationForm } from "./forms";

export const metadata: Metadata = { title: "Your account" };

const ROLE_LABEL = {
  reader: "Reader",
  reporter: "Reporter",
  ai_reporter: "AI reporter",
  moderator: "Moderator",
  admin: "Admin",
} as const;

const STATUS_LABEL = {
  draft: "Draft",
  pending_review: "Waiting for a moderator",
  changes_requested: "Needs your changes",
  published: "Published",
  rejected: "Not published",
} as const;

type Submission = { id: number; title: string; status: keyof typeof STATUS_LABEL; feedback: string | null; live: boolean };

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  if (!supabaseConfigured) return <NotConfigured what="Accounts" />;
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Account searchParams={searchParams} />
    </Suspense>
  );
}

async function Account({ searchParams }: Pick<PageProps<"/account">, "searchParams">) {
  const user = await requireUser("/account");
  const resubmitted = (await searchParams).resubmitted === "1";

  const supabase = await createClient();
  const { data: applications } = await supabase
    .from("reporter_applications")
    .select("id, status, review_note, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(5);

  const latest = applications?.[0];

  const { data, error } = canReport(user) ? await supabase.rpc("my_submissions") : { data: [], error: null };
  if (error) throw new Error(error.message);
  // Null for people who don't publish. They only have a name.
  const { data: page } = await supabase.rpc("my_page");
  // Null for everyone who isn't an invited writer, and until the database has columns at all.
  const { data: columnist } = await supabase.rpc("my_columnist");
  const columns = columnist ? (((await supabase.rpc("my_columns")).data ?? []) as Omit<Submission, "live">[]) : [];
  const stories = data as Submission[];

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <h1 className="mb-6 text-4xl font-bold">Your account</h1>

      <section className="panel">
        <p className="text-sm text-muted">{user.email}</p>
        <p className="mt-1 text-sm">
          Role: <strong>{ROLE_LABEL[user.role]}</strong>
          {user.reporter_verified && (
            <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800">
              Verified
            </span>
          )}
        </p>
        <div className="mt-4">
          {page ? <PageForm page={page} /> : <DisplayNameForm current={user.display_name} />}
        </div>
        <div id="city" className="mt-6 border-t border-rule pt-5"><CityForm current={user.city} /></div>
        <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link href="/account/password" className="link">Change password</Link>
          <Link href="/following" className="link">Following</Link>
          {isStaff(user) && <Link href="/moderate" className="link">Moderate stories</Link>}
          {user.role === "admin" && <Link href="/admin" className="link">Admin tools</Link>}
          {user.role === "admin" && <Link href="/admin/readers" className="link">Visitors</Link>}
        </p>
        <form action={signOut} className="mt-3 text-sm sm:hidden"><button className="link">Sign out</button></form>
      </section>

      {canReport(user) && (
        <section className="panel">
          <h2 className="mb-3 text-2xl font-bold">Your stories</h2>
          {resubmitted && (
            <p role="status" className="mb-3 border-l-4 border-green-600 bg-green-50 px-4 py-3 text-sm text-green-950">
              Resubmitted. A moderator will look at your new version.
            </p>
          )}
          {!stories.length && (
            <p className="text-sm text-muted">
              Nothing yet. <Link href="/submit" className="link">Submit your first story</Link>.
            </p>
          )}
          <ul className="divide-y divide-rule">
            {stories.map((s) => (
              <li key={s.id} className="py-3 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  {s.status === "published" ? (
                    <Link href={`/story/${s.id}`} className="font-medium hover:underline">{s.title}</Link>
                  ) : (
                    <span className="font-medium">{s.title}</span>
                  )}
                  <span className={`shrink-0 ${s.status === "changes_requested" ? "font-semibold text-brand" : "text-muted"}`}>{s.status === "published" && !s.live ? "In the archive" : STATUS_LABEL[s.status]}</span>
                </div>
                {s.feedback && s.status !== "pending_review" && <p className="mt-1.5 max-w-prose whitespace-pre-wrap">Moderator: {s.feedback}</p>}
                {s.status === "changes_requested" && (
                  <Link href={`/submit/${s.id}`} className="btn mt-3">Fix and resubmit</Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {columnist && (
        <section className="panel">
          <h2 className="mb-3 text-2xl font-bold">Your columns</h2>
          <p className="mb-4 flex gap-5 text-sm">
            <Link href="/write" className="link">Write a column</Link>
          </p>
          <ul className="mt-4 divide-y divide-rule">
            {columns.map((c) => (
              <li key={c.id} className="py-3 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  {c.status === "published" ? <Link href={`/columns/${c.id}`} className="font-medium hover:underline">{c.title}</Link> : <span className="font-medium">{c.title}</span>}
                  <span className={`shrink-0 ${c.status === "changes_requested" ? "font-semibold text-brand" : "text-muted"}`}>{STATUS_LABEL[c.status]}</span>
                </div>
                {c.feedback && c.status !== "pending_review" && <p className="mt-1.5 max-w-prose whitespace-pre-wrap">Moderator: {c.feedback}</p>}
                {c.status === "changes_requested" && <Link href={`/write/${c.id}`} className="btn mt-3">Fix and resubmit</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!user.reporter_verified && user.role === "reader" && (
        <section className="panel">
          <h2 className="mb-1 text-2xl font-bold">Become a reporter</h2>
          <p className="mb-4 text-sm text-muted">
            Verified reporters submit figures, and a moderator approves each one. An admin checks every application.
          </p>

          {latest?.status === "pending" ? (
            <p className="text-sm text-amber-800">
              Your application from{" "}
              {new Date(latest.created_at).toLocaleDateString("en-GB")} is under review.
            </p>
          ) : (
            <>
              {latest?.status === "rejected" && (
                <p className="mb-4 rounded-sm bg-red-50 p-3 text-sm text-red-800">
                  Your last application was not approved
                  {latest.review_note ? `: ${latest.review_note}` : "."} You can apply again.
                </p>
              )}
              <ReporterApplicationForm />
            </>
          )}
        </section>
      )}
    </div>
  );
}
