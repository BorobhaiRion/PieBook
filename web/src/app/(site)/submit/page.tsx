import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireUser } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase/config";
import SubmitForm from "./SubmitForm";

export const metadata: Metadata = { title: "Submit a story" };

export default function SubmitPage() {
  if (!supabaseConfigured) return <NotConfigured what="Submissions" />;
  return (
    <>
      <h1 className="mb-6 text-4xl font-bold">Submit a story</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Gate />
      </Suspense>
    </>
  );
}

async function Gate() {
  const user = await requireUser("/submit");
  if (user.reporter_verified) return <SubmitForm />;
  return (
    <p className="text-sm text-muted">
      Only verified reporters can submit stories.{" "}
      <Link href="/account" className="link">Apply from your account</Link>.
    </p>
  );
}
