import Link from "next/link";
import { Suspense } from "react";
import { LeadStory, SectionHeading, StoryCard, StoryLine } from "@/components/StoryCard";
import TopNews from "@/components/TopNews";
import { ColumnCard } from "@/components/ColumnCard";
import { listColumns } from "@/lib/columns";
import { arrangeFront } from "@/lib/front";
import { listStories } from "@/lib/stories";
import { topicByName } from "@/lib/topics";
import { loadVotes } from "@/lib/votes";

export default function Home() {
  return (
    <>
      <h1 className="sr-only">PieBook: international news in figures</h1>
      <Suspense fallback={<FrontSkeleton />}>
        <Front />
      </Suspense>
    </>
  );
}

async function Front() {
  const [stories, top] = await Promise.all([listStories({ limit: 50 }), listStories({ sort: "top", limit: 5 })]);
  const votes = await loadVotes(stories);
  const { lead, beside, second, latest, sections, more } = arrangeFront(stories);
  const popular = stories[0]?.is_sample ? [] : top;
  const rail = latest.length > 0 || popular.length > 0;

  return (
    <div className="flex flex-col gap-12">
      {stories[0]?.is_sample && (
        <p className="bg-sky-50 px-4 py-3 text-sm text-sky-900">
          These are sample stories with made-up numbers. Connect Supabase to see real ones.
        </p>
      )}

      {lead ? (
        <div className={`grid gap-10 ${rail ? "lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]" : ""}`}>
          <div className="flex min-w-0 flex-col gap-10">
            <LeadStory story={lead} votes={votes} />
            {beside.length > 0 && (
              <div className="grid gap-8 md:grid-cols-2">
                {beside.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
              </div>
            )}
          </div>
          {rail && (
            <aside className="flex flex-col gap-8 lg:border-l lg:border-rule lg:pl-8">
              {latest.length > 0 && (
                <section>
                  <h2 className="pb-3 text-xl font-bold">More news</h2>
                  {latest.map((s) => <StoryLine key={s.id} story={s} />)}
                </section>
              )}
              {popular.length > 0 && (
                <section>
                  <h2 className="pb-3 text-xl font-bold">Most upvoted this week</h2>
                  {popular.map((s, i) => <StoryLine key={s.id} story={s} rank={i + 1} />)}
                </section>
              )}
            </aside>
          )}
        </div>
      ) : (
        <p className="border-t-2 border-ink pt-4 text-muted">No stories are up right now. New ones arrive every day. Until then, read <Link href="/archive" className="link">the archive</Link>.</p>
      )}

      {second.length > 0 && (
        <section>
          <SectionHeading title="Latest" href="/latest" />
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {second.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
          </div>
        </section>
      )}

      <Suspense><Columns /></Suspense>

      <Suspense><TopNews /></Suspense>

      {sections.map(({ topic, items }) => (
        <section key={topic}>
          <SectionHeading title={topic} href={`/topic/${topicByName(topic).slug}`} />
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {items.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
          </div>
        </section>
      ))}

      {more.length > 0 && (
        <section>
          <SectionHeading title="More figures" href="/latest" />
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {more.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
          </div>
        </section>
      )}
    </div>
  );
}

/** Longer pieces by invited writers. Hidden until there is one. */
async function Columns() {
  // The front page still works when columns can't be read.
  const columns = await listColumns({ limit: 3 }).catch(() => []);
  if (!columns.length) return null;
  return (
    <section>
      <SectionHeading title="Columns" href="/columns" />
      <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
        {columns.map((c) => <ColumnCard key={c.id} column={c} />)}
      </div>
    </section>
  );
}

const FrontSkeleton = () => (
  <div role="status" aria-label="Loading stories" className="grid gap-4">
    <div className="skeleton h-10 max-w-2xl" />
    <div className="skeleton h-6 max-w-xl" />
    <div className="skeleton h-96" />
  </div>
);
