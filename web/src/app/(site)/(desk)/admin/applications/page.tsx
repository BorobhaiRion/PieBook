import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireAdmin } from "@/lib/auth";
import { wantsColumns } from "@/lib/apply";
import { longDate } from "@/lib/dates";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import ApplicationForm from "./ApplicationForm";

export const metadata: Metadata = { title: "Applications" };

type Application = {
  id: number; user_id: string; full_name: string; organization: string | null; portfolio_url: string | null; statement: string; created_at: string;
  status: "pending" | "approved" | "rejected"; review_note: string | null; reviewed_at: string | null; applicant: { display_name: string } | null; reviewer: { display_name: string } | null;
};
const FIELDS = "id, user_id, full_name, organization, portfolio_url, statement, created_at, status, review_note, reviewed_at, applicant:profiles!reporter_applications_user_id_fkey ( display_name ), reviewer:profiles!reporter_applications_reviewed_by_fkey ( display_name )";

export default function ApplicationsPage() {
  if (!supabaseConfigured) return <NotConfigured what="Admin tools" />;
  return (
    <>
      <h1 className="mb-2 text-4xl font-bold">Applications</h1>
      <p className="mb-8 max-w-prose text-muted">People who want to write for PieBook. Once approved, they can submit stories, and columns too if you invite them. A moderator still approves each one.</p>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Applications /></Suspense>
    </>
  );
}

async function Applications() {
  await requireAdmin();
  const supabase = await createClient();
  const [waiting, decided] = await Promise.all([
    supabase.from("reporter_applications").select(FIELDS).eq("status", "pending").order("created_at").limit(50),
    supabase.from("reporter_applications").select(FIELDS).neq("status", "pending").order("reviewed_at", { ascending: false }).limit(20),
  ]);
  const problem = waiting.error ?? decided.error;
  if (problem) throw new Error(problem.message);
  const open = waiting.data as unknown as Application[], past = decided.data as unknown as Application[];

  return (
    <div className="flex flex-col gap-12">
      {!open.length && <p className="text-muted">Nobody is waiting for an answer.</p>}
      {open.map((a) => (
        <article key={a.id} className="panel">
          <h2 className="text-2xl font-bold break-words">{a.full_name}</h2>
          <p className="mt-1 text-sm text-muted">
            Applied {longDate(a.created_at)}{a.organization && `, ${a.organization}`}. On PieBook as <Link href={`/admin/people/${a.user_id}`} className="link">{a.applicant?.display_name}</Link>.
          </p>
          <p className="mt-4 max-w-prose leading-relaxed break-words whitespace-pre-wrap">{a.statement}</p>
          {a.portfolio_url && <p className="mt-3 text-sm"><a href={a.portfolio_url} target="_blank" rel="noopener noreferrer nofollow" className="link break-all">{a.portfolio_url}</a></p>}
          <ApplicationForm id={a.id} userId={a.user_id} name={a.full_name} columns={wantsColumns(a.statement)} />
        </article>
      ))}

      {past.length > 0 && (
        <section className="panel">
          <h2 className="text-2xl font-bold">Decided</h2>
          <ul className="mt-3 divide-y divide-rule text-sm">
            {past.map((a) => (
              <li key={a.id} className="py-3">
                <p className="flex flex-wrap justify-between gap-x-6">
                  <Link href={`/admin/people/${a.user_id}`} className="font-medium hover:underline">{a.full_name}</Link>
                  <span className={a.status === "approved" ? "font-medium text-green-800" : "font-medium text-red-800"}>{a.status === "approved" ? "Approved" : "Rejected"}</span>
                </p>
                <p className="mt-0.5 text-muted">{a.reviewed_at && longDate(a.reviewed_at)}, by {a.reviewer?.display_name ?? "a former admin"}{a.review_note && `: ${a.review_note}`}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
