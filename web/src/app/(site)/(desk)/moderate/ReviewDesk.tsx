"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import ReviewPie from "./ReviewPie";

type Decided = { id: number; revision?: number; title: string; message: string; published: boolean };
const Desk = createContext<{ decided: (d: Decided) => void } | null>(null);
/** Null outside the review pages, where a form speaks for itself. */
export const useReviewDesk = () => useContext(Desk);

type Item = { id: number; title: string; topic: string; writer: string };

/* What this moderator decided today, kept in their own browser. It is for them alone: nobody is ranked or timed. */
const EVENT = "piebook-reviewed";
const today = () => new Date().toLocaleDateString("en-CA");
const read = (key: string): string[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { day: string; done: string[] } | null;
    return saved?.day === today() && Array.isArray(saved.done) ? saved.done : [];
  } catch {
    return []; // Private windows can refuse storage. The pie then starts empty.
  }
};
const subscribe = (tell: () => void) => {
  addEventListener(EVENT, tell);
  addEventListener("storage", tell);
  return () => { removeEventListener(EVENT, tell); removeEventListener("storage", tell); };
};

/** The frame around one story: how far along the pile is, what is next, and what was just decided. */
export default function ReviewDesk({ user, queue, current, base, pie, children }: {
  user: string;
  queue: Item[];
  /** The story being shown, or null when nothing waits. */
  current: number | null;
  /** The page's address, ready for a story's number at its end. */
  base: string;
  /** Only for the review pile: a story being fixed isn't today's work. */
  pie?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const key = `piebook-reviewed-${user}`;
  const done = useSyncExternalStore(subscribe, () => read(key).length, () => 0);
  const [last, setLast] = useState<Decided | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const at = queue.findIndex((q) => q.id === current);
  const next = queue.length > 1 ? queue[(at + 1) % queue.length] : null;
  const previous = queue.length > 1 ? queue[(at - 1 + queue.length) % queue.length] : null;

  // A new story starts at its top, also for people using a screen reader.
  const shown = useRef(current);
  useEffect(() => {
    if (shown.current === current) return;
    shown.current = current;
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: "start" });
  }, [current]);

  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || !(e.target instanceof Element) || e.target.closest("input, textarea, select, dialog, [contenteditable]")) return;
      if (e.key === "n" && next) router.push(`${base}${next.id}`, { scroll: false });
      else if (e.key === "p" && previous) router.push(`${base}${previous.id}`, { scroll: false });
      else if (["a", "b", "r"].includes(e.key)) {
        const button = document.querySelector<HTMLButtonElement>(`[data-key="${e.key}"]`);
        if (!button) return;
        e.preventDefault();
        // Approving publishes at once, so its key only chooses the button. Enter then presses it.
        if (e.key === "a") button.focus(); else button.click();
      }
    }
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [base, next, previous, router]);

  function decided(d: Decided) {
    setLast(d);
    try {
      const list = read(key), mark = `${d.id}.${d.revision ?? 1}`;
      localStorage.setItem(key, JSON.stringify({ day: today(), done: list.includes(mark) ? list : [...list, mark] }));
      dispatchEvent(new Event(EVENT));
    } catch { /* The count is a nicety. The decision itself is saved. */ }
  }

  const left = queue.length === 50 ? "50 or more" : String(queue.length);
  return (
    <Desk value={{ decided }}>
      {/* Each story starts here, so the pie is in sight as its slice fills. */}
      <div ref={top} tabIndex={-1} className="scroll-mt-16 outline-none" />
      {pie && (
        <div className="mb-7 flex items-center gap-5">
          <ReviewPie done={done} left={queue.length} />
          <div>
            <p className="font-serif text-2xl leading-snug font-bold">
              {queue.length ? done ? `${done} reviewed, ${left} to go` : `${left} to review` : done ? "That's the whole pie" : "Nothing to review"}
            </p>
            <p className="mt-0.5 text-sm text-muted">
              {queue.length ? "Each decision you make today fills a slice." : done ? `You reviewed ${done} today, and nothing is waiting.` : "New stories appear here as soon as they arrive."}
            </p>
          </div>
        </div>
      )}
      <div role="status">
        {last && (
          <p className="mb-6 border-l-4 border-green-600 bg-green-50 px-4 py-3 text-sm text-green-950">
            <span className="font-semibold">{last.message}</span> {last.title}{" "}
            {last.published && <Link href={`/story/${last.id}`} className="font-medium underline underline-offset-4">See it live</Link>}
          </p>
        )}
      </div>
      {current !== null && (
        <>
          <div>
            {queue.length > 1 && next && previous && (
              <nav aria-label="Stories in this pile" className="mb-5 flex items-center justify-between gap-3 text-sm">
                <p className="text-muted">Story {at + 1} of {queue.length}</p>
                <div className="flex gap-2">
                  <Link href={`${base}${previous.id}`} scroll={false} onClick={() => setLast(null)} className="btn-quiet">Previous</Link>
                  <Link href={`${base}${next.id}`} scroll={false} onClick={() => setLast(null)} className="btn-quiet">Skip for now</Link>
                </div>
              </nav>
            )}
            {children}
          </div>
          {queue.length > 1 && (
            <details className="mt-8 border-y border-rule text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold">All {left} in this pile</summary>
              <ol className="pb-2">
                {queue.map((q) => (
                  <li key={q.id} className="border-t border-rule">
                    <Link href={`${base}${q.id}`} scroll={false} aria-current={q.id === current ? "true" : undefined} className={`block py-2.5 hover:underline ${q.id === current ? "font-semibold" : ""}`}>
                      {q.title} <span className="font-normal text-muted">{q.topic}, {q.writer}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </details>
          )}
          <p className="mt-4 hidden text-xs text-muted lg:block">
            Keys: <kbd>N</kbd> next, <kbd>P</kbd> previous, <kbd>B</kbd> send back, <kbd>R</kbd> reject, <kbd>A</kbd> then <kbd>Enter</kbd> to approve.
          </p>
        </>
      )}
    </Desk>
  );
}
