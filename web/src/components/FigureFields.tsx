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
  map: { label: "World map", hint: "Countries by colour" },
  slope: { label: "Slope", hint: "Who rose, who fell" },
  rank: { label: "Ranking race", hint: "Who overtook whom" },
  waffle: { label: "100 squares", hint: "Shares you can count" },
  stripes: { label: "Stripes", hint: "Above or below normal" },
  spotlight: { label: "Spotlight", hint: "This year against the past" },
  swarm: { label: "Dot crowd", hint: "Where one stands among all" },
  gap: { label: "Gap", hint: "The distance between two" },
  treemap: { label: "Treemap", hint: "Many parts of one whole" },
  flow: { label: "Flow", hint: "From where to where" },
  stream: { label: "Stream", hint: "Parts that swell and shrink" },
  calendar: { label: "Calendar", hint: "One square for each day" },
  rose: { label: "Rose", hint: "Months or hours in a circle" },
  ridges: { label: "Ridges", hint: "Many curves in rows" },
  pyramid: { label: "Age pyramid", hint: "Men and women by age" },
  waterfall: { label: "Waterfall", hint: "What was added and taken away" },
  icons: { label: "People", hint: "Counts you can picture" },
  bubblemap: { label: "Bubble map", hint: "Totals on a map" },
};

/** What to type for each figure: the columns, and an example. */
function dataHelp(chart: Choice): { columns: string; example: string } {
  const groups = "2021, 40, Asia\n2022, 52, Asia\n2021, 30, Europe\n2022, 33, Europe";
  switch (chart) {
    case "scatter": return { columns: "One per line: name, first number, second number. A fourth column makes groups.", example: "Peru, 7.1, 76.5\nKenya, 2.0, 66.7\nJapan, 34, 84.5" };
    case "timeline": return { columns: "One per line: name, start, end. Dates can be 2024, 2024-05 or 2024-05-31. A fourth column makes groups.", example: "Planning, 2023-04, 2023-12\nBuilding, 2024, 2025\nOpening, 2026-03-01, 2026-03-14" };
    case "histogram": return { columns: "One per line: label, number. At least 10 lines.", example: "Dhaka, 34.1\nOslo, 12.4\nLima, 24.8" };
    case "forecast": return { columns: "One per line: year (2024) or month (2024-05), number. At least 6 lines, with no gaps.", example: "2019, 31\n2020, 35\n2021, 40\n2022, 44\n2023, 47\n2024, 52" };
    case "treemap": return { columns: "One per line: name, amount. 4 to 30 lines, all above zero.", example: "India, 150\nChina, 145\nBangladesh, 39\nIndonesia, 34" };
    case "flow": return { columns: "One per line: destination, amount, origin. Up to 6 origins and 10 destinations.", example: "Germany, 1.2, Ukraine\nPoland, 1.0, Ukraine\nTurkey, 2.8, Syria" };
    case "stream": case "ridges": return { columns: "One per line: moment, number, group. 3 to 8 groups, each with a number at 5 or more moments.", example: "2021, 40, Asia\n2022, 52, Asia\n2021, 30, Europe\n2022, 33, Europe" };
    case "calendar": return { columns: "One per line: day, number. At least 28 days, up to a year.", example: "2027-01-01, 351092\n2027-01-02, 402118\n2027-01-03, 388540" };
    case "rose": return { columns: "One per line: month, hour or season, number. 5 to 24 lines, in order.", example: "Jan, 12\nFeb, 9\nMar, 14\nApr, 31\nMay, 52" };
    case "pyramid": return { columns: "One per line: age, number, group. Exactly 2 groups, the youngest first.", example: "0-9, 8.1, Men\n0-9, 7.7, Women\n10-19, 9.0, Men\n10-19, 8.6, Women" };
    case "waterfall": return { columns: "One per line: name, number. First the start, then each change with + or -, then the end they add up to.", example: "2015, 100\nBirths, 30\nDeaths, -12\n2025, 118" };
    case "icons": return { columns: "One per line: name, number of people. 2 to 8 lines.", example: "Bus, 82\nRickshaw, 61\nCar, 30" };
    case "bubblemap": return { columns: "One per line: country name in English, amount. At least 3 countries.", example: "Bangladesh, 1.2\nPakistan, 1.6\nIran, 3.4" };
    case "map": return { columns: "One per line: country name in English, number. At least 10 countries.", example: "Bangladesh, 74.9\nIndia, 72.2\nNepal, 70.6" };
    case "swarm": return { columns: "One per line: name, number. At least 15 lines.", example: "Bangladesh, 2.1\nIndia, 2.0\nNepal, 1.9" };
    case "waffle": return { columns: "One per line: name, share. 2 to 6 shares that add up to 100. Write % in what is measured.", example: "Gas, 52\nCoal, 31\nOther, 17" };
    case "stripes": return { columns: "One per line: year (2024) or month (2024-05), number. At least 15 lines.", example: "2009, 0.7\n2010, 0.8\n2011, 0.6" };
    case "spotlight": return { columns: "One per line: moment, number, group. At least 3 groups, the newest one last. Months with years as groups work best.", example: "Jan, 40, 2024\nFeb, 44, 2024\nJan, 47, 2025\nFeb, 52, 2025\nJan, 61, 2026" };
    case "rank": return { columns: "One per line: year, number, name. 3 to 8 names, each with a number for every year.", example: "2000, 10.3, United States\n2000, 1.2, China\n2000, 4.9, Japan\n2025, 30.8, United States" };
    case "gap": return { columns: "One per line: moment, number, group. Exactly 2 groups, at least 4 moments.", example: "2022, 44, Approve\n2022, 52, Disapprove\n2023, 41, Approve\n2023, 55, Disapprove" };
    case "slope": case "dumbbell": return { columns: "One per line: name, number, group. Use exactly two groups, such as two years.", example: "Italy, 3.1, 2020\nItaly, 5.4, 2025\nSpain, 4.0, 2020\nSpain, 4.9, 2025" };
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
