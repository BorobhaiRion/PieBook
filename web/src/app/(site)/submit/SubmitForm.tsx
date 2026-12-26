"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import FigureFields, { type FigureDraft } from "@/components/FigureFields";
import { FILING_TOPICS } from "@/lib/topics";
import { submitStory, type SubmitState } from "./actions";

const input = "field";

export type Draft = {
  url: string; title: string; summary: string; excerpt: string; topic: string;
} & FigureDraft;

const EMPTY: Draft = { url: "", title: "", summary: "", excerpt: "", rows: "", x_title: "", y_title: "", topic: "", chart: "auto" };

/** With a story id, it fixes a story that a moderator sent back. */
export default function SubmitForm({ storyId, draft = EMPTY }: { storyId?: number; draft?: Draft }) {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitStory, {});
  // Controlled, so a rejected submission keeps everything the reporter typed.
  const [v, setV] = useState(draft);
  const [ready, setReady] = useState(false);
  const bind = (name: keyof typeof v) => ({
    name,
    value: v[name],
    onChange: (e: { target: { value: string } }) => setV((p) => ({ ...p, [name]: e.target.value })),
    className: input,
  });

  if (state.result) {
    return (
      <div className="panel max-w-xl">
        <h2 className="text-2xl font-bold">Sent to the moderators</h2>
        <p className="mt-2 text-muted">The AI has checked your figure. Your story goes live when a moderator or an admin approves it. If something needs fixing, you will see their feedback in your account.</p>
        <p className="mt-2 text-sm text-muted">What the check found: {state.result.reasons}</p>
        <div className="mt-5 flex gap-3">
          <Link href="/account/work" className="btn">Your stories</Link>
          {storyId
            ? <Link href="/submit" className="btn-quiet">Submit another</Link>
            : <button type="button" onClick={() => location.reload()} className="btn-quiet">Submit another</button>}
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-8 lg:grid-cols-2">
      {storyId && <input type="hidden" name="story_id" value={storyId} />}
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Source link
          <input {...bind("url")} type="url" required placeholder="https://" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Title
          <input {...bind("title")} required minLength={8} maxLength={200} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Section
          <select {...bind("topic")} required>
            <option value="" disabled>Choose a section</option>
            {FILING_TOPICS.map((t) => <option key={t.slug}>{t.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Summary
          <textarea {...bind("summary")} required minLength={20} maxLength={2000} rows={3} />
          <span className="text-xs font-normal text-muted">Use your own words. Don&apos;t copy the article.</span>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Passage with the numbers (optional)
          <textarea {...bind("excerpt")} maxLength={8000} rows={3} />
          <span className="text-xs font-normal text-muted">Only moderators and the AI check see this. It helps when the page can&apos;t be read automatically.</span>
        </label>
      </div>

      <div className="flex flex-col gap-4">
        <FigureFields value={v} change={(part) => setV((p) => ({ ...p, ...part }))} onReady={setReady} />

        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        <button
          disabled={pending || !ready}
          className="btn self-start"
        >
          {pending ? "Checking your figure…" : storyId ? "Resubmit story" : "Submit story"}
        </button>
      </div>
    </form>
  );
}
