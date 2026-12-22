"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { castVote } from "@/app/vote-actions";

type Props = {
  storyId: number;
  score: number;
  myVote: number;
  /** False for guests and sample stories: the score shows without buttons. */
  canVote: boolean;
  /** Tells guests how to vote. Off in lists, where it would repeat on every story. */
  invite?: boolean;
};

const Arrow = ({ down }: { down?: boolean }) => (
  <svg viewBox="0 0 16 16" aria-hidden className={`size-3.5 ${down ? "rotate-180" : ""}`}>
    <path d="M8 2.5 14.5 13h-13z" fill="currentColor" />
  </svg>
);

export default function VoteButtons({ storyId, score, myVote, canVote, invite }: Props) {
  const [vote, setVote] = useState(myVote);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  // Score without the viewer's own vote, so the display updates instantly.
  const baseScore = score - myVote;

  if (!canVote) {
    return (
      <span className="inline-flex items-center gap-3 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5 tabular-nums" title="Upvotes minus downvotes">
          <Arrow /> <span className="sr-only">Score</span> {score}
        </span>
        {invite && <Link href={`/login?next=/story/${storyId}`} className="link">Sign in to vote</Link>}
      </span>
    );
  }

  function click(value: 1 | -1) {
    const previous = vote;
    setVote(previous === value ? 0 : value);
    setError(false);
    startTransition(async () => {
      try {
        setVote(await castVote(storyId, value));
      } catch {
        setVote(previous);
        setError(true);
      }
    });
  }

  const button = (value: 1 | -1, label: string) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={vote === value}
      disabled={pending}
      onClick={() => click(value)}
      className={`flex size-10 items-center justify-center hover:bg-wash ${vote === value ? "text-brand" : "text-neutral-500"}`}
    >
      <span key={String(vote === value)} className={vote === value && vote !== myVote ? "vote-pop" : ""}><Arrow down={value === -1} /></span>
    </button>
  );

  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span className="inline-flex items-center rounded-sm border border-rule">
        {button(1, "Upvote")}
        <span className="min-w-6 text-center font-semibold tabular-nums">{baseScore + vote}</span>
        {button(-1, "Downvote")}
      </span>
      {error && <span role="alert" className="text-red-700">Vote not saved</span>}
    </span>
  );
}
