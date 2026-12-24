import type { Metadata } from "next";
import { Suspense } from "react";
import StoryList, { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import { bangladeshStories } from "@/lib/stories";

export const metadata: Metadata = {
  title: "Bangladesh in figures",
  description: "Prices, money, health, sport and more in Bangladesh, each told in one checked figure with its source.",
  alternates: { canonical: "/bangladesh" },
};

export default function BangladeshPage({ searchParams }: PageProps<"/bangladesh">) {
  return (
    <>
      <PageTitle title="Bangladesh" intro="Every PieBook story about Bangladesh, newest first." />
      <Suspense fallback={<ListLoading />}><Stories searchParams={searchParams} /></Suspense>
    </>
  );
}

async function Stories({ searchParams }: Pick<PageProps<"/bangladesh">, "searchParams">) {
  const page = pageNumber((await searchParams).page), from = (page - 1) * PAGE_SIZE;
  const stories = await bangladeshStories();
  return <StoryList stories={stories.slice(from, from + PAGE_SIZE + 1)} page={page} href={(p) => `/bangladesh?page=${p}`} empty="No stories about Bangladesh yet." />;
}
