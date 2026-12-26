"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import ColumnText from "@/components/ColumnText";
import FigureFields, { type FigureDraft } from "@/components/FigureFields";
import { readingTime } from "@/lib/column-text";
import { submitColumn, type WriteState } from "./actions";

type Kind = "figure" | "text";
export type ColumnDraft = { type: Kind; title: string; body: string; url: string } & FigureDraft;
const EMPTY: ColumnDraft = { type: "figure", title: "", body: "", url: "", rows: "", x_title: "", y_title: "", chart: "auto" };

const KINDS: Record<Kind, { label: string; hint: string }> = {
  figure: { label: "With a figure", hint: "Your words around one chart" },
  text: { label: "Plain text", hint: "Only words, like a story" },
};

/** With a column id, it fixes one that a moderator sent back. */
export default function WriteForm({ columnId, draft = EMPTY }: { columnId?: number; draft?: ColumnDraft }) {
  const [state, action, pending] = useActionState<WriteState, FormData>(submitColumn, {});
  // Controlled, so a refused column keeps everything the writer typed.
  const [v, setV] = useState(draft);
  const [drawn, setDrawn] = useState(false);
  const plain = v.type === "text", ready = plain || drawn;
  const bind = (name: "title" | "body" | "url") => ({
    name, value: v[name], className: "field",
    onChange: (e: { target: { value: string } }) => setV((p) => ({ ...p, [name]: e.target.value })),
  });

  if (state.sent) {
    return (
      <div className="panel max-w-xl">
        <h2 className="text-2xl font-bold">Sent to the moderators</h2>
        <p className="mt-2 text-muted">Your column appears when a moderator approves it. If something needs fixing, you will see their feedback in your account.</p>
        <Link href="/account/work" className="btn mt-5">Your columns</Link>
      </div>
    );
  }

  return (
    <form action={action} className={plain ? "flex max-w-3xl flex-col gap-4" : "grid gap-x-8 gap-y-6 lg:grid-cols-2"}>
      <fieldset className="lg:col-span-2">
        <legend className="mb-1 text-sm font-medium">What kind of column is it?</legend>
        <div className="grid max-w-xl grid-cols-2 gap-2">
          {(Object.keys(KINDS) as Kind[]).map((k) => (
            <label key={k} className="cursor-pointer rounded-sm border border-neutral-400 bg-white p-3 text-sm has-checked:border-ink has-checked:bg-wash has-checked:ring-1 has-checked:ring-ink has-focus-visible:outline-2">
              <input type="radio" name="type" value={k} checked={v.type === k} onChange={() => setV((p) => ({ ...p, type: k }))} className="sr-only" />
              <span className="block font-medium">{KINDS[k].label}</span>
              <span className="block text-xs text-muted">{KINDS[k].hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {columnId && <input type="hidden" name="column_id" value={columnId} />}
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">Title<input {...bind("title")} required minLength={8} maxLength={200} /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Column
          <textarea {...bind("body")} required minLength={300} maxLength={12000} rows={20} />
          <span className="text-xs font-normal text-muted">
            Leave an empty line between paragraphs. Start a line with ## for a subheading, or with a hyphen for a list. {v.body.trim() && `Reading time: ${readingTime(v.body)} min.`}
          </span>
        </label>
        {v.body.trim() && (
          <details className="border-y border-rule">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Preview the text</summary>
            <div className="pb-4"><ColumnText body={v.body} /></div>
          </details>
        )}
      </div>
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          {plain ? "Source (optional)" : "Source of your figure"}
          <input {...bind("url")} type="url" required={!plain} placeholder="https://" />
          <span className="text-xs font-normal text-muted">Readers see this link under your column.</span>
        </label>
        {!plain && <FigureFields value={v} change={(part) => setV((p) => ({ ...p, ...part }))} onReady={setDrawn} />}
        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        <button disabled={pending || !ready} className="btn self-start">{pending ? "Sending…" : columnId ? "Resubmit column" : "Send to the moderators"}</button>
      </div>
    </form>
  );
}
