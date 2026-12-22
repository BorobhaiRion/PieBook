"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import Chart from "@/components/Chart";
import { buildFigure, parseRows, type ChartType } from "@/lib/figure";
import { TOPICS } from "@/lib/topics";
import type { Figure } from "@/lib/types";
import { submitStory, type SubmitState } from "./actions";

const input = "field";

const CHARTS: { value: ChartType; label: string; hint: string }[] = [
  { value: "line", label: "Line", hint: "Change over time" },
  { value: "bar", label: "Bar", hint: "Compare amounts" },
  { value: "pie", label: "Pie", hint: "Shares of a whole" },
  { value: "forecast", label: "Forecast", hint: "Trend plus projection" },
];

const EXAMPLE = "2021, 40\n2022, 52\n2023, 61";

export type Draft = {
  url: string; title: string; summary: string; excerpt: string; rows: string;
  x_title: string; y_title: string; topic: string; chart: ChartType;
};

const EMPTY: Draft = { url: "", title: "", summary: "", excerpt: "", rows: "", x_title: "", y_title: "", topic: "", chart: "line" };

/** With a story id, it fixes a story that a moderator sent back. */
export default function SubmitForm({ storyId, draft = EMPTY }: { storyId?: number; draft?: Draft }) {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitStory, {});
  // Controlled, so a rejected submission keeps everything the reporter typed.
  const [v, setV] = useState(draft);
  const bind = (name: keyof typeof v) => ({
    name,
    value: v[name],
    onChange: (e: { target: { value: string } }) => setV((p) => ({ ...p, [name]: e.target.value })),
    className: input,
  });

  const preview = useMemo((): { figure?: Figure; error?: string } => {
    if (!v.rows.trim()) return {};
    try {
      return { figure: { id: 0, ...buildFigure(v.chart, parseRows(v.rows), v.x_title, v.y_title) } };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Check your data." };
    }
  }, [v.rows, v.chart, v.x_title, v.y_title]);

  if (state.result) {
    return (
      <div className="panel max-w-xl">
        <h2 className="text-2xl font-bold">Sent to the moderators</h2>
        <p className="mt-2 text-muted">Your story goes live when a moderator approves it. If something needs fixing, you will see their feedback in your account.</p>
        <p className="mt-2 text-sm text-muted">Automatic check: {state.result.reasons}</p>
        <div className="mt-5 flex gap-3">
          <Link href="/account" className="btn">Your stories</Link>
          {storyId
            ? <Link href="/submit" className="btn-quiet">Submit another</Link>
            : <button type="button" onClick={() => location.reload()} className="btn-quiet">Submit another</button>}
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-8 lg:grid-cols-2">
      {storyId && <input type="hidden" name="story_id" value={storyId} />}
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Source link
          <input {...bind("url")} type="url" required placeholder="https://" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Title
          <input {...bind("title")} required minLength={8} maxLength={200} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Section
          <select {...bind("topic")} required>
            <option value="" disabled>Choose a section</option>
            {TOPICS.map((t) => <option key={t.slug}>{t.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Summary
          <textarea {...bind("summary")} required minLength={20} maxLength={2000} rows={3} />
          <span className="text-xs font-normal text-muted">Use your own words. Don&apos;t copy the article.</span>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Passage with the numbers (optional)
          <textarea {...bind("excerpt")} maxLength={8000} rows={3} />
          <span className="text-xs font-normal text-muted">Only moderators see this. It helps when the page can&apos;t be read automatically.</span>
        </label>
      </div>

      <div className="flex flex-col gap-4">
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Figure type</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CHARTS.map((c) => (
              <label
                key={c.value}
                className="cursor-pointer rounded-sm border border-neutral-400 bg-white p-2 text-sm has-checked:border-ink has-checked:bg-wash has-checked:ring-1 has-checked:ring-ink has-focus-visible:outline-2"
              >
                <input
                  type="radio"
                  name="chart"
                  value={c.value}
                  checked={v.chart === c.value}
                  onChange={() => setV((p) => ({ ...p, chart: c.value }))}
                  className="sr-only"
                />
                <span className="block font-medium">{c.label}</span>
                <span className="block text-xs text-muted">{c.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Data
          <textarea {...bind("rows")} required rows={6} placeholder={EXAMPLE} className={`${input} font-mono`} />
          <span className="text-xs font-normal text-muted">
            One row per line: label, number. Add a third column to compare groups.
            {v.chart === "forecast" && " Forecasts need 6 or more years (2024) or months (2024-05)."}
          </span>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Label name
            <input {...bind("x_title")} required maxLength={60} placeholder="Year" />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Number name and unit
            <input {...bind("y_title")} required maxLength={80} placeholder="Exports (billion USD)" />
          </label>
        </div>

        <div className="min-h-64 rounded-sm border border-rule bg-white p-4">
          {preview.figure ? (
            <><p className="mb-2 text-sm font-semibold">{v.y_title}</p><Chart figure={preview.figure} height={220} label="preview" /></>
          ) : (
            <p className={`text-sm ${preview.error ? "text-red-700" : "text-muted"}`}>
              {preview.error ?? "Your figure appears here as you add data."}
            </p>
          )}
        </div>

        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        <button
          disabled={pending || !preview.figure}
          className="btn self-start"
        >
          {pending ? "Checking the source…" : storyId ? "Resubmit story" : "Submit story"}
        </button>
      </div>
    </form>
  );
}
