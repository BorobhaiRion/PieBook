"use client";

import { useState } from "react";
import { banglaCaption, instagramCaption, type Told } from "@/lib/post";
import { draftBangla } from "./actions";

export type Post = { kind: "story" | "guess"; id: number; label: string; title: string; image: string; english: string; comment: string; link: string; told: Told };

/** One thing to post: its picture, and the words in English and Bangla. */
export default function PostKit({ post, first }: { post: Post; first?: boolean }) {
  const [bangla, setBangla] = useState("");
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const asks = post.kind === "guess";

  async function draft() {
    setBusy(true); setNote(null);
    const answer = await draftBangla(post.kind, post.id).catch(() => ({ error: "That didn't work. Try again in a moment." }) as Awaited<ReturnType<typeof draftBangla>>);
    setBusy(false);
    if (answer.error) return setNote({ text: answer.error, bad: true });
    setBangla(answer.text!);
    setNote({ text: answer.warning ?? "Read it and correct it before you post. The AI can sound stiff in Bangla.", bad: !!answer.warning });
  }

  return (
    <article className="grid gap-6 border-t border-rule pt-6 md:grid-cols-[15rem_minmax(0,1fr)]">
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element -- already the exact picture to post */}
        <img src={post.image} width={1080} height={1350} alt={`Picture to post: ${post.title}`} loading={first ? "eager" : "lazy"} className="h-auto w-full max-w-60 border border-rule" />
        <a href={post.image} download={`piebook-${post.kind}-${post.id}.png`} className="btn-quiet mt-3">Save picture</a>
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        <div><p className="text-sm font-semibold text-brand">{post.label}</p><h3 className="mt-1 text-xl leading-snug font-semibold">{post.title}</h3></div>
        <Words key={`i${bangla}`} label="Instagram caption" copy="caption" initial={instagramCaption(post.told, bangla)} rows={14} />
        {!bangla && <div><button type="button" onClick={draft} disabled={busy} className="btn-quiet">{busy ? "Writing…" : "Add a Bangla draft"}</button></div>}
        {note && <p role={note.bad ? "alert" : "status"} className={`text-sm ${note.bad ? "text-red-700" : "text-muted"}`}>{note.text}</p>}
        <Words label="Link for your Story" copy="link" initial={post.link} rows={1} />
        <details className="border-y border-rule text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Words for Facebook and WhatsApp</summary>
          <div className="flex flex-col gap-5 py-4">
            <Words label="English" copy="English" initial={post.english} />
            {bangla && <Words key={bangla} label="Bangla" copy="Bangla" initial={banglaCaption(bangla, asks)} lang="bn" />}
            <Words label="First comment on Facebook" copy="first comment" initial={post.comment} rows={2} />
          </div>
        </details>
      </div>
    </article>
  );
}

function Words({ label, copy: what, initial, lang, rows = 6 }: { label: string; copy: string; initial: string; lang?: string; rows?: number }) {
  const [text, setText] = useState(initial);
  const [copied, setCopied] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied("Copied."); } catch { setCopied("Select the text and copy it."); }
  }
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm font-medium">{label}
        <textarea lang={lang} rows={rows} value={text} onChange={(e) => { setText(e.target.value); setCopied(""); }} className="field font-normal" />
      </label>
      <div className="flex items-center gap-3"><button type="button" onClick={copy} className="btn">Copy {what}</button><p role="status" className="text-sm text-muted">{copied}</p></div>
    </div>
  );
}
