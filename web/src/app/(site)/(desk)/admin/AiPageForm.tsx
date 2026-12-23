"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveAiPage } from "./actions";

export type AiPage = { name: string; handle: string; bio: string; show_model: boolean; show_provider: boolean; models: { model: string; provider: string }[] };

/** The AI's nickname and what its page says about the software behind it. */
export default function AiPageForm({ page }: { page: AiPage }) {
  const [state, action, pending] = useActionState<{ error?: string; message?: string }, FormData>(saveAiPage, {});
  // Controlled, so a refused name isn't lost.
  const [v, setV] = useState({ name: page.name, handle: page.handle, bio: page.bio });
  const bind = (name: keyof typeof v) => ({ name, value: v[name], className: "field", onChange: (e: { target: { value: string } }) => setV((p) => ({ ...p, [name]: e.target.value })) });
  const names = (key: "model" | "provider") => [...new Set(page.models.map((m) => m[key]).filter(Boolean))].join(", ") || "known after the AI's next run";
  const box = "flex min-h-10 cursor-pointer items-start gap-2.5 text-sm";
  return (
    <form action={action} className="flex max-w-xl flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">Nickname<input {...bind("name")} required minLength={2} maxLength={60} /></label>
      <label className="flex flex-col gap-1 text-sm font-medium">Page address
        <span className="flex items-center gap-1 font-normal"><span className="text-muted">/by/</span><input {...bind("handle")} required minLength={2} maxLength={48} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Small letters, numbers and single hyphens" /></span>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">About it<textarea {...bind("bio")} maxLength={400} rows={3} /></label>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Show on its page</legend>
        <label className={box}><input type="checkbox" name="show_model" defaultChecked={page.show_model} className="mt-0.5 size-4 accent-ink" /><span>Model name <span className="text-muted">({names("model")})</span></span></label>
        <label className={box}><input type="checkbox" name="show_provider" defaultChecked={page.show_provider} className="mt-0.5 size-4 accent-ink" /><span>Provider <span className="text-muted">({names("provider")})</span></span></label>
        <p className="mt-1 text-xs text-muted">The page always says that the writer is software. That can&apos;t be hidden.</p>
      </fieldset>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      {state.message && <p role="status" className="text-sm text-green-800">{state.message}</p>}
      <div className="flex items-center gap-5"><button disabled={pending} className="btn">Save</button><Link href={`/by/${page.handle}`} className="link text-sm">See its page</Link></div>
    </form>
  );
}
