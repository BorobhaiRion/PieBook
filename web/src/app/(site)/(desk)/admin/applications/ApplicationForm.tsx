"use client";

import { useActionState, useState } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import { reviewApplication } from "../actions";

export default function ApplicationForm({ id, userId, name, columns }: { id: number; userId: string; name: string; columns: boolean }) {
  const [state, action, pending] = useActionState<{ error?: string }, FormData>(reviewApplication, {});
  // Controlled, so the note isn't lost when something goes wrong.
  const [note, setNote] = useState("");
  return (
    <form action={action} className="mt-5 flex max-w-xl flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="user_id" value={userId} />
      <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium"><input type="checkbox" name="columns" defaultChecked={columns} className="size-4 accent-ink" />If approved, also invite them to write columns</label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Note to {name} (optional)
        <textarea name="note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className="field" />
        <span className="text-xs font-normal text-muted">They see it in their account if you reject them.</span>
      </label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex flex-wrap gap-3">
        <button name="decision" value="approve" disabled={pending} className="btn">{pending ? "Saving…" : "Approve"}</button>
        <ConfirmButton name="decision" value="reject" disabled={pending} danger className="btn-danger-quiet"
          title={`Reject ${name}?`} body={note.trim() ? "They see your note in their account, and can apply again." : "They won't know why, because your note is empty. They can apply again."} confirm="Reject">
          Reject
        </ConfirmButton>
      </div>
    </form>
  );
}
