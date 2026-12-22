"use client";

import { useEffect, useMemo } from "react";
import { buildFigure, chartOf, parseRows, type ChartType } from "@/lib/figure";
import { figureMeasure } from "@/lib/figure-text";
import type { Figure } from "@/lib/types";
import Chart from "./Chart";

export type Choice = ChartType | "auto";

const CHARTS: Record<Choice, { label: string; hint: string }> = {
  auto: { label: "Best fit", hint: "Picked from your data" },
  line: { label: "Line", hint: "Change over time" },
  area: { label: "Area", hint: "How a total builds up" },
  column: { label: "Column", hint: "A few moments in time" },
  bar: { label: "Bar", hint: "Compare amounts" },
  stacked: { label: "Stacked", hint: "What totals are made of" },
  dumbbell: { label: "Before and after", hint: "Two moments side by side" },
  pie: { label: "Pie", hint: "Shares of a whole" },
  scatter: { label: "Scatter", hint: "Do two things go together?" },
  heatmap: { label: "Heatmap", hint: "Many groups at once" },
  histogram: { label: "Histogram", hint: "How values are spread" },
  timeline: { label: "Timeline", hint: "When things start and end" },
  log: { label: "Huge gaps", hint: "From tiny to enormous" },
  forecast: { label: "Forecast", hint: "Trend plus projection" },
};

/** What to type for each figure: the columns, and an example. */
function dataHelp(chart: Choice): { columns: string; example: string } {
  const groups = "2021, 40, Asia\n2022, 52, Asia\n2021, 30, Europe\n2022, 33, Europe";
  switch (chart) {
    case "scatter": return { columns: "One per line: name, first number, second number. A fourth column makes groups.", example: "Peru, 7.1, 76.5\nKenya, 2.0, 66.7\nJapan, 34, 84.5" };
    case "timeline": return { columns: "One per line: name, start, end. Dates can be 2024, 2024-05 or 2024-05-31. A fourth column makes groups.", example: "Planning, 2023-04, 2023-12\nBuilding, 2024, 2025\nOpening, 2026-03-01, 2026-03-14" };
    case "histogram": return { columns: "One per line: label, number. At least 10 lines.", example: "Dhaka, 34.1\nOslo, 12.4\nLima, 24.8" };
    case "forecast": return { columns: "One per line: year (2024) or month (2024-05), number. At least 6 lines, with no gaps.", example: "2019, 31\n2020, 35\n2021, 40\n2022, 44\n2023, 47\n2024, 52" };
    case "dumbbell": return { columns: "One per line: name, number, group. Use exactly two groups, such as two years.", example: "Italy, 3.1, 2020\nItaly, 5.4, 2025\nSpain, 4.0, 2020\nSpain, 4.9, 2025" };
    case "stacked": case "heatmap": return { columns: "One per line: label, number, group.", example: groups };
    case "auto": return { columns: "One per line: label, number. Add a third column to compare groups. You can also paste name, start, end for a timeline, or name, number, number for a scatter figure.", example: "2021, 40\n2022, 52\n2023, 61\n2024, 70" };
    default: return { columns: "One per line: label, number. Add a third column to compare groups.", example: "2021, 40\n2022, 52\n2023, 61\n2024, 70" };
  }
}

export type FigureDraft = { rows: string; x_title: string; y_title: string; chart: Choice };

/** Everything needed to make a figure, with a live preview. Used for stories and for columns. */
export default function FigureFields({ value, change, onReady }: { value: FigureDraft; change: (part: Partial<FigureDraft>) => void; onReady: (ready: boolean) => void }) {
  const bind = (name: "rows" | "x_title" | "y_title") => ({
    name,
    value: value[name],
    onChange: (e: { target: { value: string } }) => change({ [name]: e.target.value }),
    className: "field",
  });
  const help = dataHelp(value.chart);
  const preview = useMemo((): { figure?: Figure; error?: string } => {
    if (!value.rows.trim()) return {};
    try {
      return { figure: { id: 0, ...buildFigure(value.chart, parseRows(value.rows, value.chart), value.x_title, value.y_title) } };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Check your data." };
    }
  }, [value.rows, value.chart, value.x_title, value.y_title]);
  const ready = !!preview.figure;
  useEffect(() => onReady(ready), [ready, onReady]);

  return (
    <>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Figure type</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(Object.keys(CHARTS) as Choice[]).map((c) => (
            <label
              key={c}
              className="cursor-pointer rounded-sm border border-neutral-400 bg-white p-2 text-sm has-checked:border-ink has-checked:bg-wash has-checked:ring-1 has-checked:ring-ink has-focus-visible:outline-2"
            >
              <input
                type="radio"
                name="chart"
                value={c}
                checked={value.chart === c}
                onChange={() => change({ chart: c })}
                className="sr-only"
              />
              <span className="block font-medium">{CHARTS[c].label}</span>
              <span className="block text-xs text-muted">{CHARTS[c].hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Data
        <textarea {...bind("rows")} required rows={6} placeholder={help.example} className={"field font-mono"} />
        <span className="text-xs font-normal text-muted">
          {help.columns}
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
          <>
            <p className="mb-2 flex justify-between gap-4 text-sm">
              <span className="font-semibold">{figureMeasure(preview.figure)}</span>
              {value.chart === "auto" && <span className="text-muted">Best fit: {CHARTS[chartOf(preview.figure)].label.toLowerCase()}</span>}
            </p>
            <Chart figure={preview.figure} height={260} label="preview" />
          </>
        ) : (
          <p className={`text-sm ${preview.error ? "text-red-700" : "text-muted"}`}>
            {preview.error ?? "Your figure appears here as you add data."}
          </p>
        )}
      </div>
    </>
  );
}
