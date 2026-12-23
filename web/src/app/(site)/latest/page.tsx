import type { Metadata } from "next";
import { Suspense } from "react";
import StoryList, { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import Link from "next/link";
import { SectionHeading, StoryCard } from "@/components/StoryCard";
import { fillUp } from "@/lib/front";
import { listStories, recentArchive } from "@/lib/stories";
import { loadVotes } from "@/lib/votes";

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
  // Thin days continue with the newest stories that have ended.
  const earlier = page === 1 ? fillUp(stories, await recentArchive().catch(() => [])) : [];
  const votes = earlier.length ? await loadVotes([]) : null;
  return (
    <>
      <StoryList stories={stories} page={page} href={(p) => `/latest?page=${p}`} empty="No stories are up right now." />
      {votes && (
        <section className="mt-14">
          <SectionHeading title={stories.length ? "Earlier figures" : "The newest ones that have ended"} href="/archive" />
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {earlier.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
          </div>
        </section>
      )}
      <p className="mt-10"><Link href="/archive" className="link">Older stories are in the archive</Link></p>
    </>
  );
}
