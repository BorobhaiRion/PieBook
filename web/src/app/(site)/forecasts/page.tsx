import type { Metadata } from "next";
import { Suspense } from "react";
import StoryList, { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import { listStories } from "@/lib/stories";

export const metadata: Metadata = { title: "Forecasts" };

export default function ForecastsPage({ searchParams }: PageProps<"/forecasts">) {
  return (
    <>
      <PageTitle title="Forecasts" intro="Where the numbers may go next. Each figure extends a past trend in a straight line. It is an estimate, not a reported fact." />
      <Suspense fallback={<ListLoading />}><List searchParams={searchParams} /></Suspense>
    </>
  );
}

async function List({ searchParams }: Pick<PageProps<"/forecasts">, "searchParams">) {
  const page = pageNumber((await searchParams).page);
  const stories = await listStories({ forecasts: true, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE });
  return <StoryList stories={stories} page={page} href={(p) => `/forecasts?page=${p}`} empty="No forecasts have been published yet." />;
}
