import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireUser } from "@/lib/auth";
import { myWork } from "@/lib/my-work";
import { supabaseConfigured } from "@/lib/supabase/config";
import WorkList from "./WorkList";

export const metadata: Metadata = { title: "My work" };

export default function WorkPage({ searchParams }: PageProps<"/account/work">) {
  if (!supabaseConfigured) return <NotConfigured what="Accounts" />;
  return (
    <>
      <h1 className="mb-6 text-4xl font-bold">My work</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><MyWork searchParams={searchParams} /></Suspense>
    </>
  );
}

async function MyWork({ searchParams }: Pick<PageProps<"/account/work">, "searchParams">) {
  const user = await requireUser("/account/work");
  const resubmitted = (await searchParams).resubmitted === "1";
  const { reports, columnist, work } = await myWork(user);
  if (!reports && !columnist) {
    return (
      <p className="max-w-prose text-muted">
        Stories and columns you send in are listed here. Verified reporters and invited column writers can send them.{" "}
        {user.role === "reader" && <Link href="/account#apply" className="link">Apply to become a reporter</Link>}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-10">
      {resubmitted && (
        <p role="status" className="border-l-4 border-green-600 bg-green-50 px-4 py-3 text-sm text-green-950">
          Resubmitted. A moderator will look at your new version.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {reports && <Link href="/submit" className="btn">Submit a story</Link>}
        {columnist && <Link href="/write" className={reports ? "btn-quiet" : "btn"}>Write a column</Link>}
      </div>
      {work.length ? <WorkList work={work} both={reports && columnist} /> : <p className="text-muted">Nothing here yet. What you send in is listed here, with any feedback from the moderators.</p>}
    </div>
  );
}
