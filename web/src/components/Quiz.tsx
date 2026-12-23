"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Question } from "@/lib/quiz";

type Record = { day: string; score: number; of: number; streak: number };
const KEY = "piebook-quiz";
const DAY = 86_400_000;

const read = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
function parse(raw: string | null): Record | null {
  try {
    const r = JSON.parse(raw ?? "null");
    return r && typeof r.day === "string" && [r.score, r.of, r.streak].every(Number.isInteger) ? r : null;
  } catch { return null; }
}
const never = () => () => {};
const say = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

/** "Which is higher?", once a day. The score and streak stay on the reader's own device. */
export default function Quiz({ questions, day }: { questions: Question[]; day: string }) {
  // What this device remembers from before. Null on the server, so the first question always shows without scripts too.
  const before = parse(useSyncExternalStore(never, read, () => null));
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState<Record | null>(null);
  const [note, setNote] = useState("");
  const next = useRef<HTMLButtonElement>(null), result = useRef<HTMLParagraphElement>(null);

  const started = at > 0 || picked !== null;
  const done = finished ?? (!started && before?.day === day ? before : null);
  useEffect(() => { if (picked !== null) next.current?.focus({ preventScroll: true }); }, [picked]);
  useEffect(() => { if (finished) result.current?.focus({ preventScroll: true }); }, [finished]);

  const question = questions[at], last = at === questions.length - 1;
  const highest = Math.max(...question.choices.map((c) => c.value));
  const right = picked !== null && question.choices[picked].value === highest;

  function choose(i: number) {
    if (picked !== null) return;
    setPicked(i);
    if (question.choices[i].value === highest) setScore(score + 1);
  }
  function forward() {
    if (!last) { setAt(at + 1); setPicked(null); return; }
    const yesterday = before && Date.parse(day) - Date.parse(before.day) === DAY;
    const record = { day, score, of: questions.length, streak: yesterday ? before.streak + 1 : 1 };
    try { localStorage.setItem(KEY, JSON.stringify(record)); } catch { /* private window: the game works, only the streak is lost */ }
    setFinished(record);
  }
  async function share(r: Record) {
    const text = `I got ${r.score} of ${r.of} in PieBook's daily "Which is higher?"`, url = location.origin;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); setNote("Copied. Paste it anywhere."); }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("Sharing didn't work on this device.");
    }
  }

  return (
    <section aria-labelledby="quiz" className="bg-ink px-4 py-7 text-white sm:px-8 lg:py-10">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="quiz" className="text-3xl font-bold sm:text-4xl">Which is higher?</h2>
          {!done && <p className="shrink-0 text-sm text-neutral-300 tabular-nums">{at + 1} of {questions.length}</p>}
        </div>
        {done ? (
          <div className="mt-5">
            <p ref={result} tabIndex={-1} className="font-serif text-6xl leading-none font-bold tabular-nums outline-none">
              {done.score} <span className="text-3xl text-neutral-300">of {done.of}</span>
            </p>
            <p className="mt-4 text-neutral-200">
              {done.streak > 1 ? `You have played ${done.streak} days in a row. ` : ""}New questions tomorrow, from the figures on this site.
            </p>
            <button type="button" onClick={() => share(done)} className="btn-light mt-5">Share your score</button>
            <p role="status" className="mt-2 min-h-5 text-sm text-neutral-300">{note}</p>
          </div>
        ) : (
          <>
            <p className="mt-2 text-lg text-neutral-200">{question.subject}</p>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4">
              {question.choices.map((c, i) => {
                const wins = c.value === highest;
                return (
                  <button key={`${at}-${i}`} type="button" onClick={() => choose(i)} aria-disabled={picked !== null}
                    className={`flex min-h-32 flex-col items-start justify-between gap-3 rounded-sm border p-4 text-left ${picked === null ? "cursor-pointer border-neutral-500 hover:border-white hover:bg-neutral-800" : `cursor-default ${wins ? "border-white" : "border-neutral-700"}`}`}>
                    <span className="font-serif text-xl leading-tight font-semibold break-words sm:text-2xl">{c.label}</span>
                    {picked !== null && (
                      <span className="w-full">
                        <span className={`text-2xl font-semibold tabular-nums ${wins ? "" : "text-neutral-300"}`}>{say(c.value)}</span>
                        {picked === i && <span className="text-sm text-neutral-300">{" "}your pick</span>}
                        {/* Only drawn when both start from zero, so a bar never misleads. */}
                        {question.choices.every((q) => q.value >= 0) && (
                          <span aria-hidden className="mt-2 block h-1.5 w-full"><span className={`quiz-bar block h-full ${wins ? "bg-[#6aa9ef]" : "bg-neutral-500"}`} style={{ width: `${Math.max(1, (c.value / highest) * 100)}%` }} /></span>
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <p role="status" className="font-semibold">{picked === null ? "" : right ? "Right." : `Not this time. It was ${question.choices.find((c) => c.value === highest)!.label}.`}</p>
              {picked !== null && (
                <div className="flex items-center gap-5">
                  <Link href={`/story/${question.story}`} prefetch={false} className="text-sm underline underline-offset-4">See the figure</Link>
                  <button ref={next} type="button" onClick={forward} className="btn-light">{last ? "See your score" : "Next"}</button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
