import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import Avatar from "@/components/Avatar";
import { ColumnPost, FollowButton, WriterRow, type Reader } from "@/components/ColumnFeed";
import { pageNumber } from "@/components/StoryList";
import { getCurrentUser } from "@/lib/auth";
import { listColumns } from "@/lib/columns";
import { createClient } from "@/lib/supabase/server";
import { followedWriters } from "@/lib/writers";

export const metadata: Metadata = { title: "Columns", description: "Longer pieces by invited writers, around a figure or in plain text." };

const POSTS = 10;

/** Set apart from the news on purpose: here people speak for themselves, so it reads like a feed of posts. */
export default function ColumnsPage({ searchParams }: PageProps<"/columns">) {
  return (
    <div className="feed-page">
      <header className="mx-auto mb-7 max-w-xl lg:max-w-4xl">
        <h1 className="font-sans text-3xl font-bold tracking-tight sm:text-4xl">Columns</h1>
        <p className="mt-1.5 text-neutral-700">People writing in their own words, with a figure or without one.</p>
      </header>
      <Suspense fallback={<Loading />}><Feed searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function theReader(): Promise<Reader> {
  if (!(await getCurrentUser())) return { me: null, following: new Set() };
  const [writers, mine] = await Promise.all([followedWriters(), (await createClient()).rpc("my_page")]);
  return { me: (mine.data as { handle: string } | null)?.handle ?? null, following: new Set(writers.map((w) => w.handle)) };
}

async function Feed({ searchParams }: Pick<PageProps<"/columns">, "searchParams">) {
  const page = pageNumber((await searchParams).page);
  const [found, reader] = await Promise.all([listColumns({ limit: POSTS + 1, offset: (page - 1) * POSTS }), theReader()]);
  const columns = found.slice(0, POSTS), more = found.length > POSTS;
  const writers = [...new Map(columns.map((c) => [c.writer.handle, c.writer])).values()];

  return (
    <div className="mx-auto max-w-xl gap-10 lg:grid lg:max-w-4xl lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="min-w-0">
        {writers.length > 1 && <WriterRow writers={writers} />}
        {columns.length ? (
          <div className="flex flex-col gap-5">{columns.map((c, i) => <ColumnPost key={c.id} column={c} reader={reader} first={!i} />)}</div>
        ) : (
          <div className="rounded-2xl border border-neutral-200 bg-white px-6 py-12 text-center">
            <p className="text-xl font-bold">{page > 1 ? "You've reached the end" : "The first columns are on their way"}</p>
            <p className="mt-2 text-muted">{page > 1 ? "There are no older columns." : "Our writers' posts will appear here."}</p>
            <Link href={page > 1 ? "/columns" : "/latest"} className="mt-5 inline-flex min-h-10 items-center rounded-full bg-columns px-5 text-sm font-semibold text-white hover:bg-teal-900">{page > 1 ? "Back to the newest" : "Read the latest stories"}</Link>
          </div>
        )}
        {columns.length > 0 && (page > 1 || more) && (
          <nav aria-label="Pages" className="mt-6 flex justify-between">
            {page > 1 ? <Link href={`/columns?page=${page - 1}`} className="btn-quiet rounded-full">Newer posts</Link> : <span />}
            {more && <Link href={`/columns?page=${page + 1}`} className="btn-quiet rounded-full">Older posts</Link>}
          </nav>
        )}
      </div>

      <aside className="mt-8 flex flex-col gap-5 self-start text-sm lg:sticky lg:top-17 lg:mt-0">
        {writers.length > 0 && (
          <section className="hidden rounded-2xl border border-neutral-200 bg-white p-5 lg:block">
            <h2 className="font-sans text-lg font-bold">Who is writing</h2>
            <ul className="mt-4 flex flex-col gap-5">
              {writers.map((w) => (
                <li key={w.handle}>
                  <div className="flex items-center gap-3">
                    <Avatar name={w.name} handle={w.handle} className="size-10 text-sm" />
                    <Link prefetch={false} href={`/by/${w.handle}`} className="min-w-0 flex-1 leading-snug font-semibold break-words hover:underline">{w.name}</Link>
                    <FollowButton writer={w} reader={reader} />
                  </div>
                  {w.bio && <p className="mt-2 line-clamp-2 leading-relaxed text-muted">{w.bio}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="px-1 leading-relaxed text-neutral-700">Columns are by invitation. A moderator reads each one before it appears. The views are the writers&apos; own.</p>
      </aside>
    </div>
  );
}

const Loading = () => (
  <div role="status" aria-label="Loading columns" className="mx-auto flex max-w-xl flex-col gap-5 lg:mx-0">
    {[0, 1].map((i) => (
      <div key={i} className="rounded-2xl border border-neutral-200 bg-white p-5">
        <div className="flex items-center gap-3"><div className="skeleton size-11 rounded-full" /><div className="skeleton h-5 w-40" /></div>
        <div className="skeleton mt-4 h-14" /><div className="skeleton mt-4 h-56 rounded-xl" />
      </div>
    ))}
  </div>
);
