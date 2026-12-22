import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import StoryList, { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import { listStories } from "@/lib/stories";
import { topicBySlug } from "@/lib/topics";

export async function generateMetadata({ params }: PageProps<"/topic/[slug]">): Promise<Metadata> {
  const topic = topicBySlug((await params).slug);
  return topic ? { title: `${topic.name} news in figures` } : {};
}

export default function TopicPage(props: PageProps<"/topic/[slug]">) {
  return <Suspense fallback={<ListLoading />}><Topic {...props} /></Suspense>;
}

async function Topic({ params, searchParams }: PageProps<"/topic/[slug]">) {
  const topic = topicBySlug((await params).slug);
  if (!topic) notFound();
  const page = pageNumber((await searchParams).page);
  const stories = await listStories({ topic: topic.name, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE });
  return (
    <>
      <PageTitle title={topic.name} />
      <StoryList stories={stories} page={page} href={(p) => `/topic/${topic.slug}?page=${p}`} empty={`No ${topic.name} stories right now.`} />
    </>
  );
}
