import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ColumnGrid } from "@/components/ColumnCard";
import { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import { getCurrentUser } from "@/lib/auth";
import { listColumns, listFollowed } from "@/lib/columns";

export const metadata: Metadata = { title: "Columns", description: "Longer pieces by invited writers, each built around one figure." };

export default function ColumnsPage({ searchParams }: PageProps<"/columns">) {
  return (
    <>
      <PageTitle title="Columns" intro="Longer pieces by invited writers, each built around one figure. The views are the writers' own." />
      <Suspense fallback={<ListLoading />}><List searchParams={searchParams} /></Suspense>
    </>
  );
}

async function List({ searchParams }: Pick<PageProps<"/columns">, "searchParams">) {
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);
  const page = pageNumber(params.page);
  const following = !!user && params.show === "following";
  const range = [PAGE_SIZE + 1, (page - 1) * PAGE_SIZE] as const;
  const columns = following ? await listFollowed(...range) : await listColumns({ limit: range[0], offset: range[1] });
  const link = (p: number) => `/columns?${following ? "show=following&" : ""}page=${p}`;
  return (
    <>
      {user && (
        <nav aria-label="Which columns" className="mb-8 flex gap-6 border-b border-rule">
          {[["/columns", "All writers", !following], ["/columns?show=following", "Writers you follow", following]].map(([href, label, here]) => (
            <Link key={String(href)} href={String(href)} aria-current={here ? "page" : undefined}
              className={`flex min-h-11 items-center border-b-[3px] font-medium ${here ? "border-brand" : "border-transparent text-muted hover:border-neutral-300"}`}>{label}</Link>
          ))}
        </nav>
      )}
      {columns.length ? <ColumnGrid columns={columns.slice(0, PAGE_SIZE)} /> : (
        <p className="text-muted">{page > 1 ? "There are no more columns." : following ? "Nothing yet. Open a writer's page and choose Follow." : "The first columns are on their way."}</p>
      )}
      {(page > 1 || columns.length > PAGE_SIZE) && (
        <nav aria-label="Pages" className="mt-10 flex justify-between border-t border-rule pt-5">
          {page > 1 ? <Link href={link(page - 1)} className="btn-quiet">Newer columns</Link> : <span />}
          {columns.length > PAGE_SIZE && <Link href={link(page + 1)} className="btn-quiet">Older columns</Link>}
        </nav>
      )}
    </>
  );
}
