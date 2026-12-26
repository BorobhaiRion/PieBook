import type { Metadata } from "next";
import { Suspense } from "react";
import Chart from "@/components/Chart";
import ColumnText from "@/components/ColumnText";
import { NotConfigured } from "@/components/NotConfigured";
import { requireStaff } from "@/lib/auth";
import { newsTime } from "@/lib/dates";
import { figureMeasure } from "@/lib/figure-text";
import { missing } from "@/lib/stories";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Figure } from "@/lib/types";
import ReviewForm from "../ReviewForm";

export const metadata: Metadata = { title: "Columns to review" };

type Item = (Figure | { id: number; kind: null }) & {
  title: string; body: string; source_url: string | null; source_trusted: boolean; author_name: string; is_own: boolean;
  created_at: string; revision: number; feedback: string | null; check_note: string | null;
};

export default function ColumnQueuePage() {
  if (!supabaseConfigured) return <NotConfigured what="Moderation tools" />;
  return (
    <>
      <h1 className="mb-6 text-4xl font-bold">Columns</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading columns…</p>}><Queue /></Suspense>
    </>
  );
}

async function Queue() {
  const user = await requireStaff();
  const supabase = await createClient();
  const [waiting, fixing] = await Promise.all(["pending_review", "changes_requested"].map((p_status) => supabase.rpc("column_queue", { p_status })));
  if (missing(waiting.error)) return <p className="text-muted">Columns need the newest database update, 0011.</p>;
  if (waiting.error ?? fixing.error) throw new Error((waiting.error ?? fixing.error)!.message);
  const items = waiting.data as Item[], sentBack = fixing.data as Item[];

  return (
    <>
      {!items.length && <p className="text-muted">No columns are waiting. Admins can invite writers under People.</p>}
      <div className="flex flex-col gap-12">
        {items.map((c) => (
          <article key={`${c.id}-${c.revision}`} className="panel grid gap-x-10 gap-y-6 md:grid-cols-2">
            <div className="min-w-0">
              <h2 className="text-2xl leading-snug font-bold">{c.title}</h2>
              <p className="mt-1.5 text-sm text-muted">{c.author_name}, {newsTime(c.created_at)}{c.revision > 1 && `, version ${c.revision}`}</p>
              <div className="mt-4 max-h-[32rem] overflow-y-auto border-y border-rule py-4"><ColumnText body={c.body} /></div>
            </div>
            <div className="min-w-0">
              {c.kind ? (
                <>
                  <p className="mb-2 text-sm font-semibold">{figureMeasure(c)}{c.is_prediction && <span className="ml-3 text-forecast">Includes a forecast</span>}</p>
                  <Chart figure={c} height={260} label={c.title} />
                </>
              ) : <p className="border-l-4 border-neutral-400 bg-wash px-4 py-3 text-sm">A column in plain text, without a figure. {c.source_url ? "Its source is below." : "It names no source, so check any facts and numbers yourself."}</p>}
              {c.source_url && <p className="mt-4 text-sm break-words"><a href={c.source_url} target="_blank" rel="noopener noreferrer nofollow" className="link">{c.source_url}</a></p>}
              {c.source_url && <p className="mt-1 text-sm text-muted">{c.source_trusted ? "Trusted source" : "This source is not on the trusted list. Check it with extra care."}</p>}
              {c.check_note && <p className="mt-4 border-l-4 border-neutral-400 bg-wash px-4 py-3 text-sm">{c.check_note}</p>}
              {c.kind && <details className="mt-3 border-y border-rule text-sm">
                <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Data in this figure</summary>
                <pre className="max-h-40 overflow-auto pb-3 text-xs">{c.data.map((d) => Object.values(d).join(", ")).join("\n")}</pre>
              </details>}
            </div>
            <div className="flex flex-col gap-4 bg-wash p-4 md:col-span-2">
              {c.feedback && <p className="text-sm whitespace-pre-wrap"><span className="font-semibold">Your team asked for:</span> {c.feedback}</p>}
              {c.is_own && user.role !== "admin"
                ? <p className="text-sm">This is your own column, so another moderator has to review it.</p>
                : <ReviewForm kind="column" id={c.id} revision={c.revision} decisions={["publish", "changes", "reject"]} />}
            </div>
          </article>
        ))}
      </div>
      {sentBack.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-3 text-2xl font-bold">Being fixed</h2>
          <ul className="divide-y divide-rule border-y border-rule text-sm">
            {sentBack.map((c) => <li key={c.id} className="py-3"><span className="font-medium">{c.title}</span> <span className="text-muted">by {c.author_name}. {c.feedback}</span></li>)}
          </ul>
        </section>
      )}
    </>
  );
}
