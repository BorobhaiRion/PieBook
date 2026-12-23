"use client";

import { useActionState, useState } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import { savePrompt, type PromptState } from "./actions";

type Props = { days: { value: string; label: string }[]; /** A question to start from. */ start?: string; prompt?: { id: number; text: string; day: string } };

/** Books a new prompt, or edits one that is still waiting. */
export default function PromptForm({ days, prompt, start = "" }: Props) {
  // Controlled, so nothing typed is lost when a day turns out to be taken.
  const [text, setText] = useState(prompt?.text ?? start);
  const [day, setDay] = useState(prompt?.day ?? "");
  const [state, action, pending] = useActionState<PromptState, FormData>(async (previous, form) => {
    const next = await savePrompt(previous, form);
    if (next.done && !prompt) setText("");
    return next;
  }, {});

  return (
    <form action={action} className="flex max-w-2xl flex-col gap-4">
      {prompt && <input type="hidden" name="id" value={prompt.id} />}
      <label className="flex flex-col gap-1 text-sm font-medium">
        Question for the AI
        <textarea name="prompt" required minLength={15} maxLength={500} rows={3} value={text} onChange={(e) => setText(e.target.value)} className="field"
          placeholder="Which 5 to 10 animals kill the most people each year, counting humans too?" />
        <span className="text-xs font-normal text-muted">Ask one clear question that can be answered with numbers. Say what to compare and in what unit. Rankings work best: the most, the largest, the fastest.</span>
      </label>
      <label className="flex max-w-xs flex-col gap-1 text-sm font-medium">
        Day
        <select name="day" value={day} onChange={(e) => setDay(e.target.value)} className="field">
          {!prompt && <option value="">Next free day</option>}
          {days.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      {state.done && <p role="status" className="text-sm font-semibold text-green-800">{state.done}</p>}
      <div className="flex gap-3">
        <button disabled={pending} className="btn">{pending ? "Saving…" : prompt ? "Save" : "Send to the AI"}</button>
        {prompt && (
          <ConfirmButton name="do" value="cancel" formNoValidate disabled={pending} danger className="btn-danger-quiet"
            title="Cancel this prompt?" body="The AI won't answer it, and its day becomes free for another question." confirm="Cancel prompt">
            Cancel prompt
          </ConfirmButton>
        )}
      </div>
    </form>
  );
}
