import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireUser } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase/config";
import { PasswordForm } from "../forms";

export const metadata: Metadata = { title: "Set a new password" };

/** Reset emails lead here, already signed in. */
export default function PasswordPage() {
  if (!supabaseConfigured) return <NotConfigured what="Accounts" />;
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-4xl font-bold">Set a new password</h1>
      <Suspense><Gate /></Suspense>
    </div>
  );
}

async function Gate() {
  await requireUser("/account/password");
  return (
    <>
      <PasswordForm />
      <p className="mt-6 text-sm"><Link href="/account" className="link">Back to your account</Link></p>
    </>
  );
}
