import type { Metadata } from "next";
import { Suspense } from "react";
import StoryList, { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import { searchStories } from "@/lib/stories";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <>
      <PageTitle title="Search" />
      <Suspense fallback={<ListLoading />}><Results searchParams={searchParams} /></Suspense>
    </>
  );
}

async function Results({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 200) : "";
  const page = pageNumber(params.page);
  const stories = await searchStories(q, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE);
  return (
    <>
      <form action="/search" role="search" className="mb-10 flex max-w-xl">
        <input key={q} name="q" type="search" required defaultValue={q} aria-label="Search stories" placeholder="Inflation, internet, forests" className="field rounded-r-none border-r-0" />
        <button className="btn rounded-l-none">Search</button>
      </form>
      {q && (
        <StoryList stories={stories} page={page} href={(p) => `/search?q=${encodeURIComponent(q)}&page=${p}`} empty={`Nothing found for “${q}”. Try fewer or simpler words.`} />
      )}
    </>
  );
}
