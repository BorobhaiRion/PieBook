/**
 * Turns plain rows of numbers into a figure (Vega-Lite spec + data).
 * worker/piebook/figure.py mirrors this file; shared/figure-cases.json tests both.
 */
import type { FigureKind } from "./types";

export type Row = { x: string; y: number; series?: string };
export type ChartType = "line" | "bar" | "pie" | "forecast";

export type BuiltFigure = {
  kind: FigureKind;
  chart_spec: Record<string, unknown>;
  data: Record<string, unknown>[];
  is_prediction: boolean;
};

const KIND: Record<ChartType, FigureKind> = {
  line: "time_series",
  bar: "comparison",
  pie: "direct_numbers",
  forecast: "forecast",
};

export const MAX_ROWS = 300;
export const MIN_FORECAST_POINTS = 6;

/** Parses pasted "label, number[, series]" lines (comma, tab or semicolon). */
export function parseRows(text: string): Row[] {
  const rows: Row[] = [];
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const sep = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
    const [x, rawY, series, ...rest] = line.split(sep).map((c) => c.trim());
    const y = Number(rawY?.replace(/[\s_%]/g, ""));
    if (!rawY || !Number.isFinite(y)) {
      if (rows.length === 0 && rawY && !/\d/.test(rawY)) continue; // header row
      throw new Error(`Line ${i + 1}: "${line.trim()}" needs a label and a number.`);
    }
    if (rest.length) {
      throw new Error(`Line ${i + 1} has too many columns. Write 1200, not 1,200, or separate columns with ";".`);
    }
    if (!x) throw new Error(`Line ${i + 1} has no label.`);
    rows.push(series ? { x, y, series } : { x, y });
  }
  if (rows.length < 2) throw new Error("Enter at least 2 rows of data.");
  if (rows.length > MAX_ROWS) throw new Error(`Use at most ${MAX_ROWS} rows.`);
  return rows;
}

export function buildFigure(type: ChartType, rows: Row[], xTitle: string, yTitle: string): BuiltFigure {
  if (type === "forecast") return buildForecast(rows, xTitle, yTitle);

  const hasSeries = rows.some((r) => r.series);
  const color = { field: "series", type: "nominal", title: null };
  let chart_spec: Record<string, unknown>;

  if (type === "pie") {
    if (hasSeries) throw new Error("Pie figures can't have a series column.");
    if (rows.some((r) => r.y < 0)) throw new Error("Pie figures can't show negative numbers.");
    if (rows.length > 12) throw new Error("Pie figures work with up to 12 slices. Try a bar figure.");
    chart_spec = {
      mark: { type: "arc", innerRadius: 50, tooltip: true },
      encoding: {
        theta: { field: "y", type: "quantitative", title: yTitle, stack: true },
        color: { field: "x", type: "nominal", title: xTitle, sort: null },
      },
    };
  } else if (type === "bar") {
    chart_spec = {
      mark: { type: "bar", tooltip: true },
      encoding: {
        y: { field: "x", type: "nominal", title: xTitle, sort: null },
        x: { field: "y", type: "quantitative", title: yTitle },
        ...(hasSeries && { color, yOffset: { field: "series" } }),
      },
    };
  } else {
    chart_spec = {
      mark: { type: "line", point: true, tooltip: true },
      encoding: {
        x: { field: "x", type: "ordinal", title: xTitle, sort: null, axis: { labelOverlap: true } },
        y: { field: "y", type: "quantitative", title: yTitle, scale: { zero: false } },
        ...(hasSeries && { color }),
      },
    };
  }
  return { kind: KIND[type], chart_spec, data: rows, is_prediction: false };
}

/** Turns a finished figure back into what the reporter typed, for editing. */
export function toForm(f: { kind: FigureKind; chart_spec: Record<string, unknown>; data: Record<string, unknown>[] }) {
  const chart = (Object.keys(KIND) as ChartType[]).find((c) => KIND[c] === f.kind)!;
  const rows = f.data.filter((d) => d.type !== "Projected");
  const sep = rows.some((d) => /,/.test(`${d.x}${d.series ?? ""}`)) ? "; " : ", ";
  const layers = [f.chart_spec, ...((f.chart_spec.layer as Record<string, unknown>[]) ?? [])];
  const titleOf = (field: string) => {
    for (const { encoding } of layers) {
      const hit = Object.values((encoding ?? {}) as Record<string, { field?: string; title?: string | null }>).find((c) => c.field === field && c.title);
      if (hit) return hit.title!;
    }
    return "";
  };
  return {
    chart,
    rows: rows.map((d) => [d.x, d.y, d.series].filter((v) => v !== undefined).join(sep)).join("\n"),
    x_title: titleOf("x"),
    // A forecast's band is drawn first and carries the title on its lower edge.
    y_title: titleOf("y") || titleOf("lo"),
  };
}

/** The next labels after a run of years ("2024") or months ("2024-05"). */
export function nextLabels(labels: string[], count: number): string[] {
  const month = labels.every((l) => /^\d{4}-(0[1-9]|1[0-2])$/.test(l));
  if (!month && !labels.every((l) => /^\d{4}$/.test(l))) {
    throw new Error('Forecasts need years ("2024") or months ("2024-05") as labels.');
  }
  const index = labels.map((l) => (month ? Number(l.slice(0, 4)) * 12 + Number(l.slice(5)) - 1 : Number(l)));
  const step = index[1] - index[0];
  if (step <= 0 || index.some((v, i) => i > 0 && v - index[i - 1] !== step)) {
    throw new Error("Forecasts need evenly spaced dates in order, with no gaps.");
  }
  return Array.from({ length: count }, (_, i) => {
    const v = index[index.length - 1] + step * (i + 1);
    return month ? `${Math.floor(v / 12)}-${String((v % 12) + 1).padStart(2, "0")}` : String(v);
  });
}

/** 97.5% Student-t quantile (Cornish-Fisher expansion; fine for df >= 4). */
function t975(df: number): number {
  const z = 1.959964;
  return (
    z +
    (z ** 3 + z) / (4 * df) +
    (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2) +
    (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3)
  );
}

const round = (v: number) => Number(v.toPrecision(6));

/** Straight-line trend with 95% prediction intervals, a third as far as the history (max 6). */
export function forecast(values: number[], cap = Infinity): { y: number; lo: number; hi: number }[] {
  const n = values.length;
  if (n < MIN_FORECAST_POINTS) throw new Error(`Forecasts need at least ${MIN_FORECAST_POINTS} data points.`);
  const mx = (n - 1) / 2;
  const my = values.reduce((a, b) => a + b, 0) / n;
  const sxx = values.reduce((s, _, i) => s + (i - mx) ** 2, 0);
  const slope = values.reduce((s, v, i) => s + (i - mx) * (v - my), 0) / sxx;
  const at = (i: number) => my + slope * (i - mx);
  const sigma = Math.sqrt(values.reduce((s, v, i) => s + (v - at(i)) ** 2, 0) / (n - 2));
  const floor = values.every((v) => v >= 0) ? 0 : -Infinity;

  return Array.from({ length: Math.min(6, Math.floor(n / 3)) }, (_, k) => {
    const i = n + k;
    const margin = t975(n - 2) * sigma * Math.sqrt(1 + 1 / n + (i - mx) ** 2 / sxx);
    const clamp = (v: number) => round(Math.min(cap, Math.max(floor, v)));
    return { y: clamp(at(i)), lo: clamp(at(i) - margin), hi: clamp(at(i) + margin) };
  });
}

/** A share of a whole can't pass 100%. Shares of GDP can. */
const ceiling = (unit: string, values: number[]) =>
  /% of (?!gdp)/i.test(unit) && values.every((v) => v <= 100) ? 100 : Infinity;

function buildForecast(rows: Row[], xTitle: string, yTitle: string): BuiltFigure {
  if (rows.some((r) => r.series)) throw new Error("Forecast figures can't have a series column.");
  const values = rows.map((r) => r.y);
  const points = forecast(values, ceiling(yTitle, values));
  const labels = nextLabels(rows.map((r) => r.x), points.length);
  const last = rows[rows.length - 1];
  const data = [
    ...rows.map((r) => ({ x: r.x, y: r.y, type: "Actual" })),
    // Repeat the last actual point so the dashed line starts where the solid one ends.
    { x: last.x, y: last.y, lo: last.y, hi: last.y, type: "Projected" },
    ...points.map((p, i) => ({ x: labels[i], ...p, type: "Projected" })),
  ];
  const x = { field: "x", type: "ordinal", title: xTitle, sort: null, axis: { labelOverlap: true } };
  return {
    kind: "forecast",
    is_prediction: true,
    data,
    chart_spec: {
      layer: [
        {
          mark: { type: "area", opacity: 0.2, color: "#f47230" },
          encoding: { x, y: { field: "lo", type: "quantitative", title: yTitle, scale: { zero: false } }, y2: { field: "hi" } },
        },
        {
          mark: { type: "line", point: true, tooltip: true },
          encoding: {
            x,
            y: { field: "y", type: "quantitative", title: yTitle, scale: { zero: false } },
            color: {
              field: "type", type: "nominal", title: null,
              scale: { domain: ["Actual", "Projected"], range: ["#257de0", "#f47230"] },
            },
            strokeDash: {
              field: "type", type: "nominal", title: null,
              scale: { domain: ["Actual", "Projected"], range: [[1, 0], [5, 4]] },
            },
          },
        },
      ],
    },
  };
}

/** Numbers in the figure that came from the source (projected values are ours). */
export function reportedNumbers(data: Record<string, unknown>[]): number[] {
  return data.filter((d) => d.type !== "Projected").map((d) => Number(d.y));
}

const numbersIn = (text: string) =>
  new Set((text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((m) => Number(m.replaceAll(",", ""))));

/** Numbers in the title or summary that are in neither the source nor the figure. */
export function unsupportedClaims(prose: string, data: Record<string, unknown>[], text: string): number[] {
  const known = numbersIn(`${text} ${data.map((d) => d.x).join(" ")}`);
  for (const d of data) for (const k of ["y", "lo", "hi"]) if (k in d) known.add(Math.abs(Number(d[k])));
  return [...numbersIn(prose)].filter((n) => !known.has(n));
}

/**
 * Shortens a long page for the AI check: its start, then the text around each reported number.
 * Free AI plans refuse requests of more than a few thousand tokens.
 */
export function relevantText(text: string, numbers: number[], max = 12_000): string {
  if (text.length <= max) return text;
  const wanted = new Set(numbers.map(Math.abs));
  const spans: [number, number][] = [[0, 2_000]];
  let used = 2_000;
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    if (!wanted.has(Number(m[0].replaceAll(",", "")))) continue;
    const last = spans[spans.length - 1];
    const from = Math.max(last[1], m.index - 300);
    const to = Math.min(text.length, m.index + 300);
    if (to <= from) continue;
    if (used + to - from > max) break;
    used += to - from;
    if (from === last[1]) last[1] = to;
    else spans.push([from, to]);
  }
  return spans.map(([a, b]) => text.slice(a, b)).join(" … ");
}

/** Which numbers don't literally appear in the source text. */
export function missingNumbers(numbers: number[], text: string): number[] {
  const found = numbersIn(text);
  return [...new Set(numbers)].filter((n) => !found.has(Math.abs(n)));
}
