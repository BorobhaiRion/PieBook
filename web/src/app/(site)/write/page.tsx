import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireUser } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import WriteForm from "./WriteForm";

export const metadata: Metadata = { title: "Write a column" };

export default function WritePage() {
  if (!supabaseConfigured) return <NotConfigured what="Columns" />;
  return (
    <>
      <h1 className="mb-6 text-4xl font-bold">Write a column</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Gate /></Suspense>
    </>
  );
}

async function Gate() {
  await requireUser("/write");
  const { data } = await (await createClient()).rpc("my_columnist");
  if (data) return <WriteForm />;
  return <p className="text-muted">Columns are by invitation for now. You can <Link href="/account#apply" className="link">apply from your account</Link>, or <Link href="/columns" className="link">read them here</Link>.</p>;
}
