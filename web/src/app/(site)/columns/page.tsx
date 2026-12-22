import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ColumnGrid } from "@/components/ColumnCard";
import { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import { listColumns } from "@/lib/columns";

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
  const page = pageNumber((await searchParams).page);
  const columns = await listColumns({ limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE });
  const link = (p: number) => `/columns?page=${p}`;
  return (
    <>
      {columns.length ? <ColumnGrid columns={columns.slice(0, PAGE_SIZE)} /> : (
        <p className="text-muted">{page > 1 ? "There are no more columns." : "The first columns are on their way."}</p>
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
