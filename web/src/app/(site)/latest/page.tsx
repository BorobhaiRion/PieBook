import type { Metadata } from "next";
import { Suspense } from "react";
import StoryList, { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import Link from "next/link";
import { listStories } from "@/lib/stories";

export const metadata: Metadata = { title: "Latest stories" };

export default function LatestPage({ searchParams }: PageProps<"/latest">) {
  return (
    <>
      <PageTitle title="Latest" />
      <Suspense fallback={<ListLoading />}><List searchParams={searchParams} /></Suspense>
    </>
  );
}

async function List({ searchParams }: Pick<PageProps<"/latest">, "searchParams">) {
  const page = pageNumber((await searchParams).page);
  const stories = await listStories({ limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE });
  return (
    <>
      <StoryList stories={stories} page={page} href={(p) => `/latest?page=${p}`} empty="No stories are up right now." />
      <p className="mt-10"><Link href="/archive" className="link">Older stories are in the archive</Link></p>
    </>
  );
}
