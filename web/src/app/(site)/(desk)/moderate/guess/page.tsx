import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import { NotConfigured } from "@/components/NotConfigured";
import { requireStaff } from "@/lib/auth";
import { longDate } from "@/lib/dates";
import { candidates, middleGuess, withUnit, type Counts, type Guess } from "@/lib/guess";
import { keyNumber } from "@/lib/key-number";
import { listStories, missing } from "@/lib/stories";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { removeGuess } from "./actions";
import GuessForm from "./GuessForm";

export const metadata: Metadata = { title: "Guess the number" };

type Saved = Guess & { answer: number; story_id: number; title: string; published: boolean; counts: Counts; guesses: number };

export default function GuessDeskPage() {
  if (!supabaseConfigured) return <NotConfigured what="Guess the number" />;
  return (
    <>
      <h1 className="mb-2 text-4xl font-bold">Guess the number</h1>
      <p className="mb-8 max-w-prose text-muted">Readers see a question, guess, and then get the real number. A question stays on the front page until the next one, for a week at most. Its story is kept off the front page meanwhile, because the headline has the answer.</p>
      <Suspense fallback={<p role="status" className="text-muted">Loading questions…</p>}><Questions /></Suspense>
    </>
  );
}

async function Questions() {
  await requireStaff();
  const [list, live] = await Promise.all([(await createClient()).rpc("guess_list"), listStories({ limit: 50 })]);
  if (missing(list.error)) return <p className="text-muted">Questions need the newest database update, 0017.</p>;
  if (list.error) throw new Error(list.error.message);
  const saved = list.data as Saved[], today = new Date().toISOString().slice(0, 10);
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.parse(today) + i * 86_400_000).toISOString().slice(0, 10)).filter((d) => !saved.some((g) => g.day === d));
  const stories = candidates(live.filter((s) => !saved.some((g) => g.story_id === s.id))).map((c) => {
    // Start from the number in the headline. Otherwise the newest one.
    const key = keyNumber(live.find((s) => s.id === c.id)!), at = key ? c.values.findLastIndex((v) => v.value === key.value) : -1;
    return { ...c, start: at < 0 ? c.values.length - 1 : at };
  });
  const showing = saved.find((g) => g.published && g.day <= today);

  return (
    <div className="flex flex-col gap-12">
      <section>
        <h2 className="mb-4 text-2xl font-bold">New question</h2>
        {stories.length && days.length
          ? <GuessForm key={`${saved.length}-${stories[0].id}`} stories={stories} days={days.map((d) => ({ value: d, label: d === today ? `Today, ${longDate(d)}` : longDate(d) }))} />
          : <p className="text-muted">No live story suits a question right now. War, deaths, disease and disasters are always left out.</p>}
      </section>
      <section>
        <h2 className="mb-4 text-2xl font-bold">Questions so far</h2>
        {!saved.length && <p className="text-muted">None yet.</p>}
        <ul>
          {saved.map((g) => (
            <li key={g.id} className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 border-t border-rule py-4">
              <div className="min-w-0 flex-1 basis-72">
                <p className="font-serif text-lg leading-snug font-semibold">{g.question}</p>
                <p className="mt-1 text-sm text-muted">
                  {g.day > today ? `Starts ${longDate(g.day)}` : g === showing ? `Showing since ${longDate(g.day)}` : longDate(g.day)}. {!g.published && "Its story was taken down, so it is hidden. "}
                  <Link href={`/story/${g.story_id}`} className="link">{g.title}</Link>
                </p>
                <p className="mt-2 text-sm tabular-nums">
                  Answer <strong>{withUnit(g.answer, g.unit)}</strong>, {g.guesses.toLocaleString("en-GB")} {g.guesses === 1 ? "guess" : "guesses"}
                  {g.counts && <>, middle guess <strong>{withUnit(middleGuess(g, g.counts), g.unit)}</strong></>}
                </p>
              </div>
              <form action={removeGuess}>
                <input type="hidden" name="id" value={g.id} />
                <ConfirmButton danger className="btn-danger-quiet" title="Remove this question?" body="Its guesses are deleted too, and shared links to it stop working. The story stays." confirm="Remove question">Remove</ConfirmButton>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
