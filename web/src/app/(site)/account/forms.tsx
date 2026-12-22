"use client";

import { useActionState } from "react";
import { applyAsReporter, changePassword, updateBio, updateDisplayName, type FormState } from "./actions";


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

export function BioForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateBio, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm">
        About you, shown with your columns
        <textarea name="bio" defaultValue={current} maxLength={400} rows={3} className="field" />
      </label>
      <Status state={state} />
      <button disabled={pending} className="btn self-start">Save</button>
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
