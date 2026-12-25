"use client";

import { useActionState, useState } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import { savePrompt, type PromptState } from "./actions";

type Props = { days: { value: string; label: string }[]; /** A question to start from. */ start?: string; prompt?: { id: number; text: string; day: string } };

/** What the AI is good at. Pressing one fills the box, to be changed before it is sent. */
const EXAMPLES = [
  { kind: "Two things against each other", text: "Do people live longer in countries with cleaner air? Highlight the 3 with the highest life expectancy." },
  { kind: "One country over the years", text: "How have income, life expectancy and births per woman changed together in Bangladesh since 1990?" },
  { kind: "Countries over the years", text: "How has internet use grown in Bangladesh, India and Pakistan since 2000?" },
  { kind: "A ranking", text: "Which 5 to 10 animals kill the most people each year, counting humans too?" },
];

/** Books a new prompt, or edits one that is still waiting. */
export default function PromptForm({ days, prompt, start = "" }: Props) {
  // Controlled, so nothing typed is lost when a day turns out to be taken.
  const [text, setText] = useState(prompt?.text ?? start);
  const [day, setDay] = useState(prompt?.day ?? "");
  const [state, action, pending] = useActionState<PromptState, FormData>(async (previous, form) => {
    const next = await savePrompt(previous, form);
    if ((next.done || next.asking) && !prompt) setText("");
    return next;
  }, {});

  return (
    <form action={action} className="flex max-w-2xl flex-col gap-4">
      {prompt && <input type="hidden" name="id" value={prompt.id} />}
      <label className="flex flex-col gap-1 text-sm font-medium">
        Question for the AI
        <textarea name="prompt" required minLength={15} maxLength={500} rows={3} value={text} onChange={(e) => setText(e.target.value)} className="field"
          placeholder="Which 5 to 10 animals kill the most people each year, counting humans too?" />
        <span className="text-xs font-normal text-muted">Ask one clear question that can be answered with numbers. Say what to compare. For countries, it can set two measures against each other or follow them over the years.</span>
      </label>
      {!prompt && (
        <div>
          <p className="text-sm font-medium">Examples to start from</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {EXAMPLES.map((e) => (
              <li key={e.kind} className="flex">
                <button type="button" onClick={() => setText(e.text)} className="w-full cursor-pointer rounded-sm border border-neutral-400 p-3 text-left text-sm transition-colors hover:border-ink hover:bg-wash">
                  <span className="block font-semibold">{e.kind}</span><span className="mt-0.5 block text-muted">{e.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <label className="flex max-w-xs flex-col gap-1 text-sm font-medium">
        Day
        <select name="day" value={day} onChange={(e) => setDay(e.target.value)} className="field">
          {!prompt && <option value="">Next free day</option>}
          {days.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      {state.done && <p role="status" className="text-sm font-semibold text-green-800">{state.done}</p>}
      {state.asking && <p role="status" className="border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-950">{state.asking}</p>}
      {state.confirm && (
        <div role="alert" className="border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="font-semibold">This can go over your free AI limit.</p>
          <p className="mt-1">{state.confirm.reason} It never costs money, but the AI may stop until the next day.</p>
          <button name="sure" value="yes" disabled={pending} className="btn-quiet mt-3">Send it anyway</button>
        </div>
      )}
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
