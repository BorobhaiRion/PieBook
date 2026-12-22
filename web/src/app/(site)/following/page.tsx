import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ColumnGrid } from "@/components/ColumnCard";
import { NotConfigured } from "@/components/NotConfigured";
import StoryList, { ListLoading, PageTitle, pageNumber } from "@/components/StoryList";
import { requireUser } from "@/lib/auth";
import { listFollowed } from "@/lib/columns";
import { supabaseConfigured } from "@/lib/supabase/config";
import { followedStories, followedWriters, WALL_SIZE } from "@/lib/writers";

export const metadata: Metadata = { title: "Following" };

export default function FollowingPage({ searchParams }: PageProps<"/following">) {
  if (!supabaseConfigured) return <NotConfigured what="Following" />;
  return (
    <>
      <PageTitle title="Following" />
      <Suspense fallback={<ListLoading />}><Following searchParams={searchParams} /></Suspense>
    </>
  );
}

async function Following({ searchParams }: Pick<PageProps<"/following">, "searchParams">) {
  await requireUser("/following");
  const [query, writers] = await Promise.all([searchParams, followedWriters()]);
  if (!writers.length) {
    return <p className="max-w-prose text-muted">You don&apos;t follow anyone yet. Open a story or <Link href="/columns" className="link">a column</Link>, choose the writer&apos;s name, then press Follow. Only you can see who you follow.</p>;
  }
  const page = pageNumber(query.page);
  const columns = query.show === "columns";
  const link = (p: number) => `/following?${columns ? "show=columns&" : ""}page=${p}`;
  const range = [WALL_SIZE + 1, (page - 1) * WALL_SIZE] as const;
  const found = columns ? await listFollowed(...range) : [];

  return (
    <>
      <ul aria-label="People you follow" className="mb-8 flex flex-wrap gap-2 text-sm font-medium">
        {writers.map((w) => (
          <li key={w.handle}><Link prefetch={false} href={`/by/${w.handle}`} className="flex min-h-10 items-center rounded-sm border border-rule px-3 hover:border-neutral-500">{w.name}{w.is_ai && <span className="ml-1.5 text-muted">AI</span>}</Link></li>
        ))}
      </ul>
      <nav aria-label="What to show" className="mb-8 flex gap-6 border-b border-rule">
        {[{ href: "/following", label: "Stories", here: !columns }, { href: "/following?show=columns", label: "Columns", here: columns }].map((t) => (
          <Link key={t.label} href={t.href} aria-current={t.here ? "page" : undefined}
            className={`flex min-h-11 items-center border-b-[3px] font-medium ${t.here ? "border-brand" : "border-transparent text-muted hover:border-neutral-300"}`}>{t.label}</Link>
        ))}
      </nav>
      {!columns ? <StoryList stories={await followedStories(...range)} size={WALL_SIZE} page={page} href={link} empty="No stories yet from the people you follow." /> : (
        <>
          {found.length ? <ColumnGrid columns={found.slice(0, WALL_SIZE)} /> : <p className="text-muted">{page > 1 ? "There are no more columns." : "No columns yet from the people you follow."}</p>}
          {(page > 1 || found.length > WALL_SIZE) && (
            <div className="mt-10 flex justify-between border-t border-rule pt-5">
              {page > 1 ? <Link href={link(page - 1)} className="btn-quiet">Newer columns</Link> : <span />}
              {found.length > WALL_SIZE && <Link href={link(page + 1)} className="btn-quiet">Older columns</Link>}
            </div>
          )}
        </>
      )}
    </>
  );
}
