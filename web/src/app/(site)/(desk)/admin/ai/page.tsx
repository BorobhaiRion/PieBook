import type { Metadata } from "next";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { aiStatus, RUN_LABEL } from "@/lib/ai-status";
import { requireAdmin } from "@/lib/auth";
import { newsTime } from "@/lib/dates";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import AiPageForm, { type AiPage } from "./AiPageForm";

export const metadata: Metadata = { title: "AI reporter" };

const RUNS_SHOWN = 10;

export default function AiReporterPage() {
  if (!supabaseConfigured) return <NotConfigured what="Admin tools" />;
  return (
    <>
      <h1 className="mb-8 text-4xl font-bold">AI reporter</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><AiReporter /></Suspense>
    </>
  );
}

async function AiReporter() {
  await requireAdmin();
  const [status, page] = await Promise.all([aiStatus(), (await createClient()).rpc("ai_page_settings")]);
  const n = (v: number) => v.toLocaleString("en-GB");
  return (
    <div className="flex flex-col gap-12">
      <section className="panel">
        <h2 className="text-2xl font-bold">How it is doing</h2>
        {!status ? <p className="mt-2 text-sm text-muted">This can&apos;t be read here. The website&apos;s server needs its service key.</p> : (
          <>
            <p className={`mt-3 border-l-4 px-4 py-3 text-sm ${status.problem ? "border-amber-500 bg-amber-50 text-amber-950" : "border-green-600 bg-green-50 text-green-950"}`}>
              {status.problem ? `${status.problem}.` : status.last ? `Working. It last looked for stories ${newsTime(status.last.started_at).toLowerCase()}.` : "It hasn't run yet."}
            </p>
            <div className="mt-6 max-w-xl">
              <p className="flex justify-between gap-4 text-sm"><span className="font-medium">AI allowance this month</span>
                <span className="text-muted tabular-nums">{status.limit ? `${n(status.used)} of ${n(status.limit)} tokens` : `${n(status.used)} tokens, no AI set up here`}</span></p>
              {status.share !== null && (
                <div aria-hidden className="mt-2 h-3 bg-rule"><div className={`h-full ${status.share >= 0.9 ? "bg-red-800" : "bg-ink"}`} style={{ width: `${Math.min(100, status.share * 100)}%` }} /></div>
              )}
              <p className="mt-2 text-xs text-muted">Tokens are pieces of words, which is how AI use is counted. When the allowance is used up, the AI stops until next month. Official figures still arrive.</p>
            </div>
            {status.runs.length > 0 && (
              <details className="mt-6 border-y border-rule text-sm">
                <summary className="flex min-h-11 cursor-pointer items-center font-semibold">What it did lately</summary>
                <ul className="pb-2">
                  {status.runs.slice(0, RUNS_SHOWN).map((r) => (
                    <li key={r.id} className="border-t border-rule py-2.5">
                      <p className="flex flex-wrap justify-between gap-x-6">
                        <span className="font-medium">{RUN_LABEL[r.kind]}</span>
                        <span className={r.ok === false ? "font-medium text-red-800" : "text-muted"}>{newsTime(r.started_at)}, {r.ok ? "done" : r.ok === false ? "failed" : r.finished_at ? "stopped" : "not finished"}</span>
                      </p>
                      {!!r.stats.errors?.length && <p className="mt-1 text-muted break-words">{r.stats.errors.length === 1 ? "1 problem" : `${r.stats.errors.length} problems`}, such as: {r.stats.errors[0]}</p>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </section>
      {page.data && (
        <section className="panel">
          <h2 className="mb-4 text-2xl font-bold">Its public page</h2>
          <AiPageForm page={page.data as AiPage} />
        </section>
      )}
    </div>
  );
}
