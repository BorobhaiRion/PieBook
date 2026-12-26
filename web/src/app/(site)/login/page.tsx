import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNext } from "@/lib/link";
import { supabaseConfigured } from "@/lib/supabase/config";
import LoginForm from "./LoginForm";
import { NotConfigured } from "@/components/NotConfigured";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  if (!supabaseConfigured) return <NotConfigured what="Accounts" />;
  return (
    <Suspense>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}

async function Form({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { next, error, new: isNew } = await searchParams;
  return (
    <>
      {error && (
        <p className="mx-auto mb-4 max-w-sm text-sm text-red-700">
          That link was invalid or expired. Please sign in again.
        </p>
      )}
      <LoginForm next={safeNext(next)} start={isNew ? "signup" : "signin"} />
    </>
  );
}
