"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { applyAsReporter, changePassword, saveCity, savePage, updateDisplayName, type FormState } from "./actions";
import { CITY_CHOICES } from "@/lib/forecast";
import { WISHES, type Wish } from "@/lib/apply";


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
        Save name
      </button>
    </form>
  );
}

/** Whose weather to show. Private, unlike the name. */
export function CityForm({ current }: { current: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveCity, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm">
        Your city
        {/* The key shows a newly saved city: forms go back to their first value after sending. */}
        <select key={current} name="city" defaultValue={current ?? ""} className="field min-h-11">
          <option value="">None, show the whole world</option>
          {CITY_CHOICES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
      </label>
      <Status state={state} />
      <button disabled={pending} className="btn self-start">Save city</button>
    </form>
  );
}

/** The public page of someone who publishes: nickname, address and a few words, beside how it will look. */
export function PageForm({ page }: { page: { name: string; handle: string; bio: string; public: boolean } }) {
  const [state, action, pending] = useActionState<FormState, FormData>(savePage, {});
  // Controlled, so a refused name isn't lost.
  const [v, setV] = useState({ name: page.name, handle: page.handle, bio: page.bio });
  const bind = (name: keyof typeof v) => ({ name, value: v[name], className: "field", onChange: (e: { target: { value: string } }) => setV((p) => ({ ...p, [name]: e.target.value })) });
  const changed = v.name.trim() !== page.name || v.handle.trim() !== page.handle || v.bio.trim() !== page.bio;
  return (
    <form action={action} className="grid gap-x-10 gap-y-8 md:grid-cols-2">
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Nickname, shown on everything you publish
          <input {...bind("name")} required minLength={2} maxLength={60} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Page address
          <span className="flex items-center gap-1 font-normal"><span className="text-muted">/by/</span><input {...bind("handle")} required minLength={2} maxLength={48} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Small letters, numbers and single hyphens" /></span>
          {v.handle !== page.handle && <span className="text-xs font-normal text-amber-900">Links to your old address will stop working.</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          About you
          <textarea {...bind("bio")} maxLength={400} rows={4} />
          <span className="text-xs font-normal text-muted">{400 - v.bio.length} characters left</span>
        </label>
        {/* Once they type again, an old answer no longer describes the form. */}
        {(state.error || !changed) && <Status state={state} />}
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending} className="btn">{pending ? "Saving…" : "Save"}</button>
          {page.public && <Link href={`/by/${page.handle}`} className="btn-quiet">See your page</Link>}
        </div>
      </div>
      <div aria-hidden className="self-start bg-wash p-5 sm:p-6">
        <p className="mb-4 text-xs text-muted">{changed ? "How it will look" : "How it looks"}</p>
        <p className="font-serif text-3xl leading-tight font-bold break-words">{v.name.trim() || "Your nickname"}</p>
        <p className="mt-3 font-serif text-lg leading-relaxed break-words">{v.bio.trim() || <span className="text-muted">A few words about you appear here.</span>}</p>
        <p className="mt-4 text-sm break-all text-muted">/by/{v.handle}</p>
      </div>
    </form>
  );
}

export function ReporterApplicationForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(applyAsReporter, {});
  if (state.message) return <Status state={state} />;
  return (
    <form action={action} className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-1 text-sm">What do you want to write?</legend>
        <div className="flex flex-wrap gap-x-6">
          {(Object.keys(WISHES) as Wish[]).map((w) => (
            <label key={w} className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm"><input type="radio" name="wish" value={w} required className="size-4 accent-ink" />{WISHES[w]}</label>
          ))}
        </div>
      </fieldset>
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
        Why do you want to write for PieBook, and about what?
        <textarea name="statement" required minLength={20} maxLength={1900} rows={4} className="field" />
      </label>
      <Status state={state} />
      <button disabled={pending} className="btn self-start">
        {pending ? "Sending…" : "Send application"}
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
