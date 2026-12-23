"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import ColumnText from "@/components/ColumnText";
import FigureFields, { type FigureDraft } from "@/components/FigureFields";
import { readingTime } from "@/lib/column-text";
import { submitColumn, type WriteState } from "./actions";

export type ColumnDraft = { title: string; body: string; url: string } & FigureDraft;
const EMPTY: ColumnDraft = { title: "", body: "", url: "", rows: "", x_title: "", y_title: "", chart: "auto" };

/** With a column id, it fixes one that a moderator sent back. */
export default function WriteForm({ columnId, draft = EMPTY }: { columnId?: number; draft?: ColumnDraft }) {
  const [state, action, pending] = useActionState<WriteState, FormData>(submitColumn, {});
  // Controlled, so a refused column keeps everything the writer typed.
  const [v, setV] = useState(draft);
  const [ready, setReady] = useState(false);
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
    <form action={action} className="grid gap-8 lg:grid-cols-2">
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
          Source of your figure
          <input {...bind("url")} type="url" required placeholder="https://" />
          <span className="text-xs font-normal text-muted">Readers see this link under your column.</span>
        </label>
        <FigureFields value={v} change={(part) => setV((p) => ({ ...p, ...part }))} onReady={setReady} />
        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        <button disabled={pending || !ready} className="btn self-start">{pending ? "Checking the source…" : columnId ? "Resubmit column" : "Send to the moderators"}</button>
      </div>
    </form>
  );
}
