import type { Metadata } from "next";
import { Suspense } from "react";
import ActivityPage, { type Filter } from "@/components/ActivityPage";
import { NotConfigured } from "@/components/NotConfigured";
import { requireAdmin } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Activity log" };

const FILTERS: Filter[] = [
  { value: "", label: "Everything" }, { value: "people", label: "People", show: "people" }, { value: "stories", label: "Stories", show: "stories" },
  { value: "columns", label: "Columns", show: "columns" }, { value: "ai", label: "AI reporter", show: "ai" },
];

export default function LogPage({ searchParams }: PageProps<"/admin/log">) {
  if (!supabaseConfigured) return <NotConfigured what="Admin tools" />;
  return (
    <>
      <h1 className="mb-2 text-4xl font-bold">Activity log</h1>
      <p className="mb-6 max-w-prose text-muted">Who approved what, and who changed someone&apos;s access. It fills itself, and nobody can edit it on the website.</p>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Log searchParams={searchParams} /></Suspense>
    </>
  );
}

async function Log({ searchParams }: Pick<PageProps<"/admin/log">, "searchParams">) {
  await requireAdmin();
  return <ActivityPage base="/admin/log" filters={FILTERS} query={await searchParams} empty="Nothing here yet. Decisions appear as soon as they are made." />;
}
