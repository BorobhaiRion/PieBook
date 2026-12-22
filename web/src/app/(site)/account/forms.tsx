"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { applyAsReporter, changePassword, savePage, updateDisplayName, type FormState } from "./actions";


function Status({ state }: { state: FormState }) {
  if (state.error) return <p role="alert" className="text-sm text-red-700">{state.error}</p>;
  if (state.message) return <p role="status" className="text-sm text-green-800">{state.message}</p>;
  return null;
}

export function DisplayNameForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateDisplayName, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm">
        Display name
        <input name="display_name" defaultValue={current} maxLength={60} className="field" />
      </label>
      <Status state={state} />
      <button disabled={pending} className="btn self-start">
        Save
      </button>
    </form>
  );
}

/** The public page of someone who publishes: nickname, address and a few words. */
export function PageForm({ page }: { page: { name: string; handle: string; bio: string; public: boolean } }) {
  const [state, action, pending] = useActionState<FormState, FormData>(savePage, {});
  // Controlled, so a refused name isn't lost.
  const [v, setV] = useState({ name: page.name, handle: page.handle, bio: page.bio });
  const bind = (name: keyof typeof v) => ({ name, value: v[name], className: "field", onChange: (e: { target: { value: string } }) => setV((p) => ({ ...p, [name]: e.target.value })) });
  return (
    <form action={action} className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">Your public page</h2>
      <label className="flex flex-col gap-1 text-sm">
        Nickname, shown on everything you publish
        <input {...bind("name")} required minLength={2} maxLength={60} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Page address
        <span className="flex items-center gap-1"><span className="text-muted">/by/</span><input {...bind("handle")} required minLength={2} maxLength={48} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Small letters, numbers and single hyphens" /></span>
        {v.handle !== page.handle && <span className="text-xs text-muted">Links to your old address will stop working.</span>}
      </label>
      <label className="flex flex-col gap-1 text-sm">
        About you
        <textarea {...bind("bio")} maxLength={400} rows={3} />
      </label>
      <Status state={state} />
      <div className="flex items-center gap-5">
        <button disabled={pending} className="btn">Save</button>
        {page.public ? <Link href={`/by/${page.handle}`} className="link text-sm">See your page</Link> : <span className="text-sm text-muted">Readers can see it once you have published.</span>}
      </div>
    </form>
  );
}

export function ReporterApplicationForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(applyAsReporter, {});
  if (state.message) return <Status state={state} />;
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Full legal name
        <input name="full_name" required maxLength={120} className="field" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Organization (optional)
        <input name="organization" maxLength={120} className="field" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Portfolio or profile link (optional)
        <input name="portfolio_url" type="url" placeholder="https://" className="field" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Why do you want to report on PieBook?
        <textarea name="statement" required minLength={20} maxLength={2000} rows={4} className="field" />
      </label>
      <Status state={state} />
      <button disabled={pending} className="btn self-start">
        {pending ? "Sending…" : "Apply to be a reporter"}
      </button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(changePassword, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        New password
        <input name="password" type="password" required minLength={8} autoComplete="new-password" className="field" />
      </label>
      <Status state={state} />
      <button disabled={pending} className="btn self-start">{pending ? "Saving…" : "Save password"}</button>
    </form>
  );
}
