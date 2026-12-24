"use client";

import { useActionState, useState } from "react";
import { suggestSlider, withUnit, type Candidate } from "@/lib/guess";
import { saveGuess, type GuessState } from "./actions";

/** Choose a story and one of its numbers, write the question, check the slider. */
export default function GuessForm({ stories, days }: { stories: (Candidate & { start: number })[]; days: { value: string; label: string }[] }) {
  const [id, setId] = useState(stories[0].id);
  const story = stories.find((s) => s.id === id)!;
  const [row, setRow] = useState(story.start);
  const [unit, setUnit] = useState(story.unit);
  const [question, setQuestion] = useState("");
  const answer = story.values[row].value;
  const [slider, setSlider] = useState(() => asText(suggestSlider(answer, story.unit, id)));
  const [state, action, pending] = useActionState<GuessState, FormData>(saveGuess, {});

  function choose(next: number) {
    const s = stories.find((x) => x.id === next)!;
    setId(next); setRow(s.start); setUnit(s.unit); setQuestion("");
    setSlider(asText(suggestSlider(s.values[s.start].value, s.unit, next)));
  }

  return (
    <form action={action} className="flex max-w-2xl flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Story
        <select name="story" value={id} onChange={(e) => choose(Number(e.target.value))} className="field">
          {stories.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        The number to guess
        <select value={row} onChange={(e) => { const r = Number(e.target.value); setRow(r); setSlider(asText(suggestSlider(story.values[r].value, unit, id))); }} className="field">
          {story.values.map((v, i) => <option key={i} value={i}>{v.label}: {v.value.toLocaleString("en-GB", { maximumFractionDigits: 6 })}</option>)}
        </select>
        <span className="text-xs font-normal text-muted">{story.measure}</span>
        <input type="hidden" name="answer" value={answer} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Question
        <textarea name="question" required minLength={15} maxLength={140} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} className="field"
          placeholder="How much more does cooking oil cost in Bangladesh than a year ago?" />
        <span className="text-xs font-normal text-muted">Say the place, the year and what is counted. Don&apos;t give the number away.</span>
      </label>
      <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <legend className="mb-1 text-sm font-medium">Slider</legend>
        {(["low", "high", "step"] as const).map((k) => (
          <label key={k} className="flex flex-col gap-1 text-xs text-muted">
            {{ low: "From", high: "To", step: "Step" }[k]}
            <input name={k} required inputMode="decimal" value={slider[k]} onChange={(e) => setSlider({ ...slider, [k]: e.target.value })} className="field text-ink" />
          </label>
        ))}
        <label className="flex flex-col gap-1 text-xs text-muted">
          Unit
          <input name="unit" maxLength={24} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="%, $, million people" className="field text-ink" />
        </label>
      </fieldset>
      <p className="text-sm text-muted">Readers will see <strong className="font-semibold text-ink">{withUnit(Number(slider.low) || 0, unit)}</strong> to <strong className="font-semibold text-ink">{withUnit(Number(slider.high) || 0, unit)}</strong>. The answer is <strong className="font-semibold text-ink">{withUnit(answer, unit)}</strong>.</p>
      <label className="flex max-w-xs flex-col gap-1 text-sm font-medium">
        Day
        <select name="day" className="field">{days.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select>
      </label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      {state.done && <p role="status" className="text-sm font-semibold text-green-800">{state.done}</p>}
      <div><button disabled={pending} className="btn">{pending ? "Saving…" : "Save question"}</button></div>
    </form>
  );
}

const asText = (s: { low: number; high: number; step: number }) => ({ low: String(s.low), high: String(s.high), step: String(s.step) });
