"use client";

import { useActionState } from "react";
import { decideQuestion, type PromptState } from "./actions";

/** Yes or no to a question that could go over the free limit. */
export default function Decision({ id }: { id: number }) {
  const [state, action, pending] = useActionState<PromptState, FormData>(decideQuestion, {});
  return (
    <form action={action} className="mt-4 flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <label className="flex max-w-xl flex-col gap-1 text-sm font-medium">
        Reason, if you refuse (optional)
        <input name="note" maxLength={500} className="field font-normal" placeholder="Ask it again next week, please" />
      </label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex gap-3">
        <button name="decision" value="allow" disabled={pending} className="btn">Allow</button>
        <button name="decision" value="refuse" disabled={pending} className="btn-danger-quiet">Refuse</button>
      </div>
    </form>
  );
}
