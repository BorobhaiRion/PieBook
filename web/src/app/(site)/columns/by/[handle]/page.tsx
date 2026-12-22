import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ColumnGrid } from "@/components/ColumnCard";
import { ListLoading } from "@/components/StoryList";
import { getWriter, listColumns } from "@/lib/columns";
import { followWriter } from "../../actions";

async function load(params: Promise<{ handle: string }>) {
  const { handle } = await params;
  const writer = /^[a-z0-9-]{1,60}$/.test(handle) ? await getWriter(handle) : null;
  if (!writer) notFound();
  return writer;
}

export async function generateMetadata({ params }: PageProps<"/columns/by/[handle]">): Promise<Metadata> {
  const w = await load(params);
  return { title: `Columns by ${w.name}`, description: w.bio || undefined, alternates: { canonical: `/columns/by/${w.handle}` } };
}

export default function WriterPage({ params }: PageProps<"/columns/by/[handle]">) {
  return <Suspense fallback={<ListLoading />}><Writer params={params} /></Suspense>;
}

async function Writer({ params }: Pick<PageProps<"/columns/by/[handle]">, "params">) {
  const w = await load(params);
  const columns = await listColumns({ handle: w.handle, limit: 50 });
  return (
    <>
      <header className="mb-8 border-b border-rule pb-8">
        <p className="text-sm font-semibold text-brand"><Link href="/columns" className="hover:underline">Columns</Link></p>
        <h1 className="mt-1 text-4xl font-bold sm:text-5xl">{w.name}</h1>
        {w.bio && <p className="prose-news mt-3 max-w-[65ch]">{w.bio}</p>}
        <div className="mt-4 flex items-center gap-4">
          {!w.is_me && (
            <form action={followWriter}>
              <input type="hidden" name="handle" value={w.handle} />
              <button name="on" value={w.following ? "0" : "1"} className={w.following ? "btn-quiet" : "btn"}>{w.following ? "Following" : "Follow"}</button>
            </form>
          )}
          <p className="text-sm text-muted">{w.followers} {w.followers === 1 ? "follower" : "followers"}</p>
        </div>
      </header>
      {columns.length ? <ColumnGrid columns={columns} /> : <p className="text-muted">No columns yet.</p>}
    </>
  );
}
