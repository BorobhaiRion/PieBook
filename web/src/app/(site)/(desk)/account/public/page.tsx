import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireUser } from "@/lib/auth";
import { myWork } from "@/lib/my-work";
import { supabaseConfigured } from "@/lib/supabase/config";
import { PageForm } from "../forms";

export const metadata: Metadata = { title: "Your public page" };

export default function PublicPage() {
  if (!supabaseConfigured) return <NotConfigured what="Accounts" />;
  return (
    <>
      <h1 className="mb-2 text-4xl font-bold">Public page</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Edit /></Suspense>
    </>
  );
}

async function Edit() {
  const { page } = await myWork(await requireUser("/account/public"));
  if (!page) {
    return <p className="max-w-prose text-muted">Only people who publish have a public page. You can change your name in <Link href="/account/settings" className="link">Settings</Link>.</p>;
  }
  return (
    <>
      <p className="mb-8 max-w-prose text-muted">{page.public ? "What readers see when they choose your name." : "Readers can see this page once you have published."}</p>
      <PageForm page={page} />
    </>
  );
}
