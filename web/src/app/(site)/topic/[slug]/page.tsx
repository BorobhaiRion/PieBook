import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import StoryList, { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import { SectionHeading, StoryCard } from "@/components/StoryCard";
import { listArchive, listStories } from "@/lib/stories";
import { topicBySlug } from "@/lib/topics";
import { loadVotes } from "@/lib/votes";

const DIGS = "Odd, funny and surprising numbers that nobody asked for, dug up from open data once a week.";

export async function generateMetadata({ params }: PageProps<"/topic/[slug]">): Promise<Metadata> {
  const topic = topicBySlug((await params).slug);
  if (topic?.name === "Digs") return { title: "Digs: odd and surprising numbers", description: DIGS };
  return topic ? { title: `${topic.name} news in figures` } : {};
}

export default function TopicPage(props: PageProps<"/topic/[slug]">) {
  return <Suspense fallback={<ListLoading />}><Topic {...props} /></Suspense>;
}

async function Topic({ params, searchParams }: PageProps<"/topic/[slug]">) {
  const topic = topicBySlug((await params).slug);
  if (!topic) notFound();
  const page = pageNumber((await searchParams).page);
  const [stories, earlier] = await Promise.all([
    listStories({ topic: topic.name, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE }),
    page === 1 ? listArchive({ topic: topic.name, limit: 6 }) : [],
  ]);
  const votes = await loadVotes([]);
  return (
    <>
      <PageTitle title={topic.name} intro={topic.name === "Digs" ? DIGS : undefined} />
      <StoryList stories={stories} page={page} href={(p) => `/topic/${topic.slug}?page=${p}`} empty={`No ${topic.name} stories right now.`} />
      {earlier.length > 0 && (
        <section className="mt-14">
          <SectionHeading title="From the archive" href={`/archive?topic=${topic.slug}`} />
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {earlier.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
          </div>
        </section>
      )}
    </>
  );
}
