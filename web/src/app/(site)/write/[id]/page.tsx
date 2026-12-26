import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireUser } from "@/lib/auth";
import { toForm } from "@/lib/figure";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Figure } from "@/lib/types";
import WriteForm from "../WriteForm";

export const metadata: Metadata = { title: "Fix your column" };

type Mine = { title: string; body: string; url: string | null; feedback: string | null } & (Pick<Figure, "kind" | "chart_spec" | "data"> | { kind: null });

export default function FixColumnPage({ params }: PageProps<"/write/[id]">) {
  if (!supabaseConfigured) return <NotConfigured what="Columns" />;
  return (
    <>
      <h1 className="mb-6 text-4xl font-bold">Fix your column</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading your column…</p>}><Fix params={params} /></Suspense>
    </>
  );
}

async function Fix({ params }: Pick<PageProps<"/write/[id]">, "params">) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  await requireUser(`/write/${id}`);
  // Null unless it is this writer's column and a moderator sent it back.
  const { data, error } = await (await createClient()).rpc("my_column", { p_column: id });
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const { title, body, url, feedback, ...figure } = data as Mine;
  return (
    <>
      <div className="mb-8 border-l-4 border-brand bg-wash px-4 py-3">
        <h2 className="text-lg font-bold">What the moderator asked for</h2>
        <p className="mt-1 max-w-prose whitespace-pre-wrap">{feedback}</p>
      </div>
      <WriteForm columnId={id} draft={{ title, body, url: url ?? "", ...(figure.kind ? { type: "figure" as const, ...toForm(figure) } : { type: "text" as const, rows: "", x_title: "", y_title: "", chart: "auto" as const }) }} />
    </>
  );
}
