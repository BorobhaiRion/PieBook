"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import GuessScale from "./GuessScale";
import ShareLinks from "./ShareLinks";
import { callDatabase } from "@/lib/browser-rpc";
import { closerThan, valueAt, verdict, withUnit, type Guess, type GuessResult } from "@/lib/guess";

const never = () => () => {};
const WORDS = { exact: "Exactly right.", close: "Very close.", low: "It is higher than you thought.", high: "It is lower than you thought." };

/** A question, a slider and then the truth. The guess stays on the reader's own device; only a total is kept. */
export default function GuessNumber({ guess, heading: Heading = "h2" }: { guess: Guess; heading?: "h1" | "h2" }) {
  const key = `piebook-guess-${guess.id}`;
  const kept = useSyncExternalStore(never, () => { try { return localStorage.getItem(key); } catch { return null; } }, () => null);
  const before = kept !== null && Number.isFinite(Number(kept)) ? Number(kept) : null;
  const middle = valueAt(guess, Math.round((guess.high - guess.low) / guess.step / 2));
  const [value, setValue] = useState(middle);
  const [moved, setMoved] = useState(false);
  const [state, setState] = useState<"open" | "asking" | "failed">("open");
  const [result, setResult] = useState<(GuessResult & { mine: number }) | null>(null);
  const told = useRef<HTMLParagraphElement>(null);
  const say = (v: number) => withUnit(v, guess.unit);

  // Someone who guessed before sees the answer again, without being counted twice.
  useEffect(() => {
    if (before === null) return;
    let gone = false;
    callDatabase<GuessResult>("make_guess", { p_id: guess.id }).then((r) => { if (!gone) setResult({ ...r, mine: before }); }).catch(() => { if (!gone) setState("failed"); });
    return () => { gone = true; };
  }, [before, guess.id]);

  async function send() {
    setState("asking");
    try {
      const r = await callDatabase<GuessResult>("make_guess", { p_id: guess.id, p_value: value });
      try { localStorage.setItem(key, String(value)); } catch { /* private window: it only forgets */ }
      setResult({ ...r, mine: value });
      setState("open");
      requestAnimationFrame(() => told.current?.focus({ preventScroll: true }));
    } catch { setState("failed"); }
  }

  const better = result?.counts ? closerThan(guess, result.counts, result.mine, result.answer) : null;
  return (
    <section aria-labelledby={key} className="border-t-2 border-ink bg-wash px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-3xl">
        <p className="text-sm font-semibold text-brand">Guess the number</p>
        <Heading id={key} className="mt-1.5 text-3xl leading-[1.1] font-bold sm:text-4xl">{guess.question}</Heading>
        {!result ? (
          <>
            <output htmlFor={`${key}-slider`} className="mt-6 block font-serif text-6xl leading-none font-bold tracking-tight tabular-nums sm:text-7xl">{say(value)}</output>
            <input id={`${key}-slider`} type="range" min={guess.low} max={guess.high} step={guess.step} value={value} aria-label="Your guess" aria-valuetext={say(value)}
              disabled={state === "asking" || before !== null} onChange={(e) => { setValue(Number(e.target.value)); setMoved(true); }} className="guess-slider mt-6" />
            <div className="mt-1 flex justify-between text-sm text-muted tabular-nums"><span>{say(guess.low)}</span><span>{say(guess.high)}</span></div>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
              <button type="button" onClick={send} disabled={!moved || state === "asking"} className="btn min-h-11 px-6">{state === "asking" ? "Checking…" : "Show the real number"}</button>
              <p role="status" className="text-sm text-muted">{state === "failed" ? "The answer can't be read right now. Please try again in a moment." : moved ? "" : "Move the slider to your guess first."}</p>
            </div>
          </>
        ) : (
          <>
            <p ref={told} tabIndex={-1} className="mt-6 outline-none">
              <span className="font-serif text-6xl leading-none font-bold tracking-tight tabular-nums sm:text-7xl">{say(result.answer)}</span>
              <span className="mt-3 block text-lg">
                {WORDS[verdict(guess, result.mine, result.answer)]}
                {better !== null && better > 0 && ` You were closer than ${better}% of readers.`}
              </span>
            </p>
            <div className="mt-7"><GuessScale guess={guess} answer={result.answer} counts={result.counts} mine={result.mine} /></div>
            <div className="mt-7 grid gap-6 border-t border-rule pt-6 md:grid-cols-2">
              <div className="min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element -- drawn at the size it is shown */}
                <img src={`/figure/${result.story.id}/card-0.svg?v=g${guess.id}`} width={600} height={300} alt={`Figure: ${result.story.title}`} className="block h-auto w-full bg-white p-3" />
              </div>
              <div>
                <h3 className="text-xl leading-snug font-semibold">{result.story.title}</h3>
                <p className="mt-3"><Link href={`/story/${result.story.id}`} className="btn">Read the story</Link></p>
                <p className="mt-6 mb-2 text-sm font-semibold">What would your friends guess?</p>
                <ShareLinks path={`/guess/${guess.id}`} text={`${guess.question} Guess before you look:`} />
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
