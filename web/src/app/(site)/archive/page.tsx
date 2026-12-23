import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import StoryList, { ListLoading, PAGE_SIZE, PageTitle, pageNumber } from "@/components/StoryList";
import { listArchive } from "@/lib/stories";
import { topicBySlug, TOPICS } from "@/lib/topics";

export const metadata: Metadata = { title: "Archive", description: "Every figure PieBook has published, newest first." };

export default function ArchivePage({ searchParams }: PageProps<"/archive">) {
  return (
    <>
      <PageTitle title="Archive" intro="Stories that have left the front page. Their numbers were right on the day they were published and are not updated." />
      <Suspense fallback={<ListLoading />}><List searchParams={searchParams} /></Suspense>
    </>
  );
}

async function List({ searchParams }: Pick<PageProps<"/archive">, "searchParams">) {
  const params = await searchParams;
  const page = pageNumber(params.page);
  const topic = typeof params.topic === "string" ? topicBySlug(params.topic) : undefined;
  const stories = await listArchive({ topic: topic?.name, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE });
  const choice = (href: string, label: string, here: boolean) => (
    <li key={href}>
      <Link href={href} aria-current={here ? "page" : undefined} className={`flex min-h-10 items-center rounded-sm border px-3 ${here ? "border-ink bg-ink text-white" : "border-rule hover:border-neutral-500"}`}>{label}</Link>
    </li>
  );
  return (
    <>
      <nav aria-label="Sections in the archive" className="mb-8">
        <ul className="flex flex-wrap gap-2 text-sm font-medium">
          {choice("/archive", "All", !topic)}
          {TOPICS.map((t) => choice(`/archive?topic=${t.slug}`, t.short, t === topic))}
        </ul>
      </nav>
      <StoryList stories={stories} page={page} href={(p) => `/archive?${topic ? `topic=${topic.slug}&` : ""}page=${p}`} empty="Nothing here yet. Stories arrive a week after they are published." />
    </>
  );
}
