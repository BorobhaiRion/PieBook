import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/config";
import { NotConfigured } from "@/components/NotConfigured";
import { signOut } from "../login/actions";
import { DisplayNameForm, ReporterApplicationForm } from "./forms";

export const metadata: Metadata = { title: "Your account" };

const ROLE_LABEL = {
  reader: "Reader",
  reporter: "Reporter",
  ai_reporter: "AI reporter",
  admin: "Admin",
} as const;

const STATUS_LABEL = {
  draft: "Draft",
  pending_review: "In review",
  published: "Published",
  rejected: "Not published",
} as const;

export default function AccountPage() {
  if (!supabaseConfigured) return <NotConfigured what="Accounts" />;
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Account />
    </Suspense>
  );
}

async function Account() {
  const user = await requireUser("/account");

  const supabase = await createClient();
  const { data: applications } = await supabase
    .from("reporter_applications")
    .select("id, status, review_note, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(5);

  const latest = applications?.[0];

  const { data: stories } = await supabase
    .from("stories")
    .select("id, title, status, review_note, created_at")
    .eq("author_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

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
          <DisplayNameForm current={user.display_name} />
        </div>
        <p className="mt-5 flex gap-5 text-sm">
          <Link href="/account/password" className="link">Change password</Link>
          {user.role === "admin" && <Link href="/admin" className="link">Admin tools</Link>}
        </p>
        <form action={signOut} className="mt-3 text-sm sm:hidden"><button className="link">Sign out</button></form>
      </section>

      {user.reporter_verified && (
        <section className="panel">
          <h2 className="mb-3 text-2xl font-bold">Your stories</h2>
          {!stories?.length && (
            <p className="text-sm text-muted">
              Nothing yet. <Link href="/submit" className="link">Submit your first story</Link>.
            </p>
          )}
          <ul className="divide-y divide-rule">
            {stories?.map((s) => (
              <li key={s.id} className="py-3 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  {s.status === "published" ? (
                    <Link href={`/story/${s.id}`} className="font-medium hover:underline">{s.title}</Link>
                  ) : (
                    <span className="font-medium">{s.title}</span>
                  )}
                  <span className="shrink-0 text-muted">{STATUS_LABEL[s.status as keyof typeof STATUS_LABEL]}</span>
                </div>
                {s.review_note && <p className="mt-1 text-muted">Reviewer: {s.review_note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!user.reporter_verified && (
        <section className="panel">
          <h2 className="mb-1 text-2xl font-bold">Become a reporter</h2>
          <p className="mb-4 text-sm text-muted">
            Verified reporters can publish figures. An admin checks every application.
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
