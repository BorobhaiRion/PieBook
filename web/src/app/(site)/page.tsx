import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LeadStory, SectionHeading, StoryCard, StoryLine } from "@/components/StoryCard";
import GuessNumber from "@/components/GuessNumber";
import NewYear from "@/components/NewYear";
import NumberStrip from "@/components/NumberStrip";
import Quiz from "@/components/Quiz";
import WeatherToday, { WeatherLine } from "@/components/WeatherToday";
import TopNews from "@/components/TopNews";
import { ColumnCard } from "@/components/ColumnCard";
import { listColumns } from "@/lib/columns";
import { arrangeFront, fillUp, numbersFrom } from "@/lib/front";
import { currentGuess } from "@/lib/guesses";
import { keyNumber } from "@/lib/key-number";
import { isNewYear } from "@/lib/new-year";
import { makeQuiz } from "@/lib/quiz";
import { listStories, recentArchive } from "@/lib/stories";
import { topicByName } from "@/lib/topics";
import type { Story } from "@/lib/types";
import { loadVotes } from "@/lib/votes";

export const metadata: Metadata = { alternates: { canonical: "/", types: { "application/rss+xml": "/feed.xml" } } };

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
  await connection(); // the page depends on the time, also without a database
  // The front page still works when ended stories can't be read.
  const [all, old, question] = await Promise.all([listStories({ limit: 50 }), recentArchive().catch(() => []), currentGuess().catch(() => null)]);
  // The story behind today's question stays off the page, because its headline has the answer.
  const secret = question?.story, open = (list: Story[]) => list.filter((s) => s.id !== secret);
  const live = open(all), ended = open(old);
  const earlier = fillUp(live, ended);
  // On a day without new stories, the newest ended ones take the whole page.
  const stories = live.length ? live : earlier;
  const votes = await loadVotes(live);
  const { lead, beside, second, latest, popular, sections } = arrangeFront(live.length ? all : earlier, secret);
  const numbers = numbersFrom(stories, lead?.id, (s) => !!keyNumber(s));
  const day = new Date().toISOString().slice(0, 10);
  const quiz = makeQuiz([...live, ...ended.filter((s) => !live.some((l) => l.id === s.id))], day);
  const rail = latest.length > 0 || popular.length > 0;

  return (
    <div className="flex flex-col gap-12">
      {isNewYear() && <NewYear />}
      {stories[0]?.is_sample && (
        <p className="bg-sky-50 px-4 py-3 text-sm text-sky-900">
          These are sample stories with made-up numbers. Connect Supabase to see real ones.
        </p>
      )}

      {!live.length && lead && (
        <p className="border-l-4 border-neutral-400 bg-wash px-4 py-3 text-sm">Today&apos;s figures are on their way. Until they are checked, these are the newest ones.</p>
      )}

      <div className="flex flex-col gap-5">
        <NumberStrip stories={numbers.stories} leadId={lead?.id} title={live.length ? numbers.title : "In numbers"} />
        {/* Keeps its height while loading, so the lead doesn't jump. */}
        <Suspense fallback={<div className="h-12" />}><WeatherLine /></Suspense>
      </div>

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
                  {popular.map(({ story, rank }) => <StoryLine key={story.id} story={story} rank={rank} />)}
                </section>
              )}
            </aside>
          )}
        </div>
      ) : (
        <p className="border-t-2 border-ink pt-4 text-muted">No stories are up right now. New ones arrive every day. Until then, read <Link href="/archive" className="link">the archive</Link>.</p>
      )}

      {question && <GuessNumber key={question.guess.id} guess={question.guess} />}

      {second.length > 0 && (
        <section>
          <SectionHeading title="Latest" href="/latest" />
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {second.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
          </div>
        </section>
      )}

      {sections.length > 0 && (
        <section aria-labelledby="by-section">
          <h2 id="by-section" className="sr-only">This week by section</h2>
          <div className="grid gap-x-8 gap-y-12 max-sm:[&>div:nth-child(n+6)]:hidden md:grid-cols-2 lg:grid-cols-3">
            {sections.map(({ topic, items: [first, ...others] }) => (
              <div key={topic} className="flex min-w-0 flex-col">
                <SectionHeading title={topic} href={`/topic/${topicByName(topic).slug}`} small />
                <div className="grid"><StoryCard story={first} votes={votes} plain /></div>
                {others.length > 0 && <div className="mt-3 [&>article:first-child]:border-t-0 max-sm:[&>article:nth-child(n+2)]:hidden">{others.map((s) => <StoryLine key={s.id} story={s} />)}</div>}
              </div>
            ))}
          </div>
        </section>
      )}

      {live.length > 0 && earlier.length > 0 && (
        <section>
          <SectionHeading title="Earlier figures" href="/archive" />
          <div className="grid gap-8 max-sm:[&>article:nth-child(n+3)]:hidden md:grid-cols-2 lg:grid-cols-3">
            {earlier.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
          </div>
        </section>
      )}

      <Suspense><WeatherToday /></Suspense>

      {quiz.length > 0 && <Quiz key={day} questions={quiz} day={day} />}

      <Suspense><Columns /></Suspense>

      <Suspense><TopNews /></Suspense>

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
