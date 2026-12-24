import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import GuessNumber from "@/components/GuessNumber";
import GuessScale from "@/components/GuessScale";
import { SectionHeading } from "@/components/StoryCard";
import { longDate } from "@/lib/dates";
import { currentGuess, pastGuesses } from "@/lib/guesses";

export const metadata: Metadata = {
  title: "Guess the number",
  description: "One question about the news. Move the slider, then see the real number and what other readers thought.",
  alternates: { canonical: "/guess" },
};

export default function GuessPage() {
  return (
    <Suspense fallback={<div role="status" aria-label="Loading the question" className="skeleton h-96" />}>
      <Today />
    </Suspense>
  );
}

async function Today() {
  const [now, past] = await Promise.all([currentGuess(), pastGuesses()]);
  return (
    <div className="flex flex-col gap-14">
      {now ? <GuessNumber key={now.guess.id} guess={now.guess} heading="h1" /> : (
        <div>
          <h1 className="text-4xl font-bold sm:text-5xl">Guess the number</h1>
          <p className="mt-5 border-t border-rule pt-4 text-muted">There is no question right now. Try <Link href="/#quiz" className="link">Which is higher?</Link> on the front page.</p>
        </div>
      )}
      {past.length > 0 && (
        <section>
          <SectionHeading title="What readers thought, and what is true" />
          <ul className="grid gap-x-12 gap-y-12 md:grid-cols-2">
            {past.map((g) => (
              <li key={g.id} className="border-t border-rule pt-4">
                <p className="text-xs text-muted">{longDate(g.day)}</p>
                <h3 className="mt-1 mb-5 text-xl leading-snug font-semibold"><Link href={`/story/${g.story_id}`} className="hover:underline">{g.question}</Link></h3>
                <GuessScale guess={g} answer={g.answer} counts={g.counts} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
