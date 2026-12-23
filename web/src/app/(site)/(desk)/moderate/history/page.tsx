import type { Metadata } from "next";
import { Suspense } from "react";
import ActivityPage, { type Filter } from "@/components/ActivityPage";
import { NotConfigured } from "@/components/NotConfigured";
import { requireStaff } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "History" };

const FILTERS: Filter[] = [
  { value: "", label: "Everyone's", show: "reviews" }, { value: "mine", label: "Mine", show: "reviews", mine: true }, { value: "stories", label: "Stories", show: "stories" }, { value: "columns", label: "Columns", show: "columns" },
];

export default function HistoryPage({ searchParams }: PageProps<"/moderate/history">) {
  if (!supabaseConfigured) return <NotConfigured what="Moderation tools" />;
  return (
    <>
      <h1 className="mb-2 text-4xl font-bold">History</h1>
      <p className="mb-6 max-w-prose text-muted">What your team decided, with the feedback that went to each writer.</p>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><History searchParams={searchParams} /></Suspense>
    </>
  );
}

async function History({ searchParams }: Pick<PageProps<"/moderate/history">, "searchParams">) {
  await requireStaff();
  return <ActivityPage base="/moderate/history" filters={FILTERS} query={await searchParams} empty="Nothing here yet. Each decision appears as soon as it is made." />;
}
