import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireUser } from "@/lib/auth";
import { toForm } from "@/lib/figure";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { FigureKind } from "@/lib/types";
import SubmitForm from "../SubmitForm";

export const metadata: Metadata = { title: "Fix your story" };

type Submission = {
  title: string; summary: string; topic: string; url: string; excerpt: string; feedback: string | null;
  kind: FigureKind; chart_spec: Record<string, unknown>; data: Record<string, unknown>[];
};

export default function FixPage({ params }: PageProps<"/submit/[id]">) {
  if (!supabaseConfigured) return <NotConfigured what="Submissions" />;
  return (
    <>
      <h1 className="mb-6 text-4xl font-bold">Fix your story</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading your story…</p>}><Fix params={params} /></Suspense>
    </>
  );
}

async function Fix({ params }: Pick<PageProps<"/submit/[id]">, "params">) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  await requireUser(`/submit/${id}`);
  const supabase = await createClient();
  // Null unless it is this writer's story and a moderator sent it back.
  const { data, error } = await supabase.rpc("my_submission", { p_story: id });
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const { title, summary, topic, url, excerpt, feedback, ...figure } = data as Submission;

  return (
    <>
      <div className="mb-8 border-l-4 border-brand bg-wash px-4 py-3">
        <h2 className="text-lg font-bold">What the moderator asked for</h2>
        <p className="mt-1 max-w-prose whitespace-pre-wrap">{feedback}</p>
      </div>
      <SubmitForm storyId={id} draft={{ title, summary, topic, url, excerpt, ...toForm(figure) }} />
    </>
  );
}
