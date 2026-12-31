/**
 * Turns plain rows of numbers into a figure (Vega-Lite spec + data).
 * worker/piebook/figure.py mirrors this file; shared/figure-cases.json tests both.
 */
import type { FigureKind } from "./types";

/** A label and a number: most figures. */
export type Point = { x: string; y: number; series?: string };
/** A named dot with two numbers, for scatter figures. */
export type Dot = { label: string; x: number; y: number; series?: string };
/** Something that starts and ends, for timelines. */
export type Span = { x: string; start: string; end: string; series?: string };
export type Row = Point | Dot | Span;

export const CHARTS = ["line", "area", "column", "bar", "stacked", "dumbbell", "pie", "scatter", "heatmap", "histogram", "timeline", "forecast", "log", "map", "slope", "rank", "waffle", "stripes", "spotlight", "swarm", "gap",
  "treemap", "icons", "flow", "pyramid", "waterfall", "bubblemap", "stream", "calendar", "rose", "ridges"] as const;
export type ChartType = (typeof CHARTS)[number];

/**
 * Drawn by the website itself (figure-special.ts). The stored figure only names them, because the database
 * refuses drawing instructions that calculate or load anything.
 */
export const SPECIAL = ["map", "slope", "rank", "waffle", "stripes", "spotlight", "swarm", "gap",
  "treemap", "icons", "flow", "pyramid", "waterfall", "bubblemap", "stream", "calendar", "rose", "ridges"] as const;
export type Special = (typeof SPECIAL)[number];
export const specialOf = (f: { chart_spec: Record<string, unknown> }): Special | null => SPECIAL.find((s) => s === f.chart_spec.name) ?? null;

export type BuiltFigure = {
  kind: FigureKind;
  chart_spec: Record<string, unknown>;
  data: Record<string, unknown>[];
  is_prediction: boolean;
};

const KIND: Record<ChartType, FigureKind> = {
  line: "time_series", area: "time_series", column: "time_series", timeline: "time_series",
  bar: "comparison", stacked: "comparison", dumbbell: "comparison", scatter: "comparison", heatmap: "comparison", histogram: "comparison", log: "comparison",
  pie: "direct_numbers", forecast: "forecast",
  map: "comparison", slope: "comparison", swarm: "comparison", waffle: "direct_numbers",
  rank: "time_series", stripes: "time_series", spotlight: "time_series", gap: "time_series",
  treemap: "direct_numbers", icons: "direct_numbers", flow: "comparison", pyramid: "comparison", waterfall: "comparison", bubblemap: "comparison",
  stream: "time_series", calendar: "time_series", rose: "time_series", ridges: "time_series",
};

export const MAX_ROWS = 300;
const MAX_DAYS = 370; // a calendar shows a whole year
const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const SEXES = ["men women", "female male", "females males", "boys girls"];
export const MIN_FORECAST_POINTS = 6;
const MAX_GROUPS = 8; // as many colours as readers can tell apart
const MAX_YEARS = 30; // earlier years are all grey, so a spotlight can have more groups than colours

const DATE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
const isTime = (label: string) => DATE.test(label) || /^\d{4}-Q[1-4]$/.test(label);
const toNumber = (cell: string | undefined) => (cell ? Number(cell.replace(/[\s_%]/g, "")) : NaN);
const isPoint = (r: Row): r is Point => "y" in r && !("label" in r);
const groups = (rows: Row[]) => [...new Set(rows.flatMap((r) => (r.series ? [r.series] : [])))];

/**
 * Reads pasted lines (comma, tab or semicolon). What the columns mean depends on the figure:
 * "label, number[, group]", "name, number, number[, group]" or "task, start, end[, group]".
 * "auto" works it out from the data.
 */
export function parseRows(text: string, chart: ChartType | "auto" = "line"): Row[] {
  const lines: { cells: string[]; at: string }[] = [];
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const sep = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
    const cells = line.split(sep).map((c) => c.trim());
    if (!lines.length && cells[1] && !/\d/.test(cells[1])) continue; // header row
    lines.push({ cells, at: `Line ${i + 1}` });
  }
  if (lines.length < 2) throw new Error("Enter at least 2 rows of data.");
  const mostRows = chart === "calendar" || chart === "auto" ? MAX_DAYS : MAX_ROWS;
  if (lines.length > mostRows) throw new Error(`Use at most ${mostRows} rows.`);

  const every = (test: (c: string[]) => boolean) => lines.every((l) => l.cells.length >= 3 && test(l.cells));
  const spans = chart === "timeline" || (chart === "auto" && every((c) => DATE.test(c[1]) && DATE.test(c[2]) && c[1] <= c[2]));
  const dots = chart === "scatter" || (chart === "auto" && !spans && every((c) => Number.isFinite(toNumber(c[2])) && !isTime(c[2])));
  const width = spans || dots ? 4 : 3;

  return lines.map(({ cells, at }): Row => {
    const [first, second, third] = cells;
    if (cells.length > width) throw new Error(`${at} has too many columns. Write 1200, not 1,200, or separate columns with ";".`);
    if (!first) throw new Error(`${at} has no label.`);
    const series = cells[width - 1] ? { series: cells[width - 1] } : {};
    if (spans) {
      if (!DATE.test(second ?? "") || !DATE.test(third ?? "")) throw new Error(`${at} needs a start and an end, like 2024, 2024-05 or 2024-05-31.`);
      if (endOf(third) <= second) throw new Error(`${at} ends before it starts.`);
      return { x: first, start: second, end: third, ...series };
    }
    const n = toNumber(second);
    if (!Number.isFinite(n)) throw new Error(`${at}: "${cells.join(", ")}" needs a label and a number.`);
    if (dots) {
      const m = toNumber(third);
      if (!Number.isFinite(m)) throw new Error(`${at} needs a name and two numbers.`);
      return { label: first, x: n, y: m, ...series };
    }
    return { x: first, y: n, ...series };
  });
}

/** The moment after a period ends: "2024" → "2025", "2024-12" → "2025-01-01". */
function endOf(label: string): string {
  const [y, m = 1, d = 1] = label.split("-").map(Number);
  const next = label.length === 4 ? Date.UTC(y + 1, 0, 1) : label.length === 7 ? Date.UTC(y, m, 1) : Date.UTC(y, m - 1, d + 1);
  return new Date(next).toISOString().slice(0, 10);
}

/** Do these shares make up a whole? */
const isWhole = (rows: Point[], unit: string) =>
  unit.includes("%") && rows.every((r) => r.y > 0) && Math.abs(rows.reduce((t, r) => t + r.y, 0) - 100) <= 2;

/** Is the largest over 100 times the smallest? Normal bars would hide the small ones. */
const isHugeGap = (rows: Point[]) => rows.every((r) => r.y > 0) && Math.max(...rows.map((r) => r.y)) >= 100 * Math.min(...rows.map((r) => r.y));

const LOG_NOTE = " (each step is 10 times more)";

/** Picks the figure that shows this data best. The worker follows the same rules. */
export function recommend(rows: Row[], unit: string): ChartType {
  if (rows.some((r) => "start" in r)) return "timeline";
  if (rows.some((r) => "label" in r)) return "scatter";
  const points = rows.filter(isPoint);
  const series = groups(points);
  const labels = [...new Set(points.map((r) => r.x))];
  const time = labels.every(isTime), positive = points.every((r) => r.y >= 0);
  const months = labels.every((l) => MONTH_NAMES.includes(l.slice(0, 3).toLowerCase()));
  const full = points.length === labels.length * Math.max(1, series.length);

  if (!series.length) {
    if (time && points.length >= 60 && labels.every((l) => l.length === 10)) return "calendar";
    if (time) return labels.length <= 3 ? "column" : "line";
    if (months && points.length === 12 && positive && Math.max(...points.map((r) => r.y)) >= 1.5 * Math.min(...points.map((r) => r.y))) return "rose";
    if (isWhole(points, unit) && points.length <= 20) return points.length <= 3 ? "pie" : points.length <= 6 ? "waffle" : "treemap";
    if (points.length > 25) return "swarm";
    return isHugeGap(points) ? "log" : "bar";
  }
  if (full && !time && labels.length >= 4 && positive && SEXES.includes(series.map((s) => s.toLowerCase()).sort().join(" ")) && labels.every((l) => /^\d/.test(l))) return "pyramid";
  if (months && labels.length >= 4 && series.length >= 3 && series.length <= MAX_YEARS && series.every((s) => /^\d{4}$/.test(s))) return "spotlight";
  if (series.length > MAX_GROUPS || (!time && series.length > 2 && labels.length * series.length > 24)) return "heatmap";
  if (time) return series.length === 2 && full && labels.length >= 6 ? "gap" : "line";
  if (series.length === 2 && labels.length >= 3 && series.every(isTime)) return full && labels.length >= 5 && labels.length <= 12 ? "slope" : "dumbbell";
  if (series.length > 1 && labels.every((l) => isWhole(points.filter((r) => r.x === l), unit))) return "stacked";
  return "bar";
}

/** Names each dot, except where the name would run into one already there. */
function withTags(rows: Dot[]): Record<string, unknown>[] {
  const size = (key: "x" | "y") => Math.max(...rows.map((r) => r[key])) - Math.min(...rows.map((r) => r[key])) || 1;
  const [w, h] = [size("x"), size("y")];
  const named: Dot[] = [];
  return rows.map((r) => {
    const free = named.length < 20 && named.every((n) => Math.abs(n.x - r.x) / w > 0.16 || Math.abs(n.y - r.y) / h > 0.09);
    if (free) named.push(r);
    return { ...r, tag: free ? r.label : "" };
  });
}

export function buildFigure(type: ChartType | "auto", rows: Row[], xTitle: string, yTitle: string): BuiltFigure {
  const chart = type === "auto" ? recommend(rows, yTitle) : type;
  if (rows.length > (chart === "calendar" ? MAX_DAYS : MAX_ROWS)) throw new Error(`Use at most ${MAX_ROWS} rows.`);
  const series = groups(rows);
  const most = chart === "spotlight" ? MAX_YEARS : MAX_GROUPS;
  if (series.length > most && chart !== "heatmap") throw new Error(`Use at most ${most} groups, or a heatmap.`);
  const color = { field: "series", type: "nominal", title: null };
  const done = (chart_spec: Record<string, unknown>, data: Record<string, unknown>[] = rows): BuiltFigure =>
    ({ kind: KIND[chart], chart_spec, data, is_prediction: false });

  if (chart === "timeline") {
    const spans = rows.filter((r): r is Span => "start" in r);
    if (spans.length !== rows.length) throw new Error("Timelines need a start and an end on every line.");
    const time = { type: "temporal", scale: { type: "utc" }, title: null };
    return done(
      {
        mark: { type: "bar", tooltip: true },
        encoding: {
          y: { field: "x", type: "nominal", title: null, sort: null },
          x: { field: "start", ...time }, x2: { field: "to" },
          ...(series.length && { color }),
        },
      },
      // An end of "2024" means the whole of 2024, so the bar runs up to the next day.
      spans.map((r) => ({ ...r, to: endOf(r.end) })),
    );
  }
  if (chart === "scatter") {
    if (!rows.every((r) => "label" in r)) throw new Error("Scatter figures need a name and two numbers on every line.");
    const axis = (field: string, title: string) => ({ field, type: "quantitative", title, scale: { zero: false } });
    const encoding = { x: axis("x", xTitle), y: axis("y", yTitle) };
    return done({
      encoding,
      layer: [
        { mark: { type: "point", size: 80, tooltip: { content: "data" } }, ...(series.length && { encoding: { color } }) },
        { mark: { type: "text", dy: -11 }, encoding: { text: { field: "tag", type: "nominal" } } },
      ],
    }, withTags(rows as Dot[]));
  }

  const points = rows.filter(isPoint);
  if (points.length !== rows.length) throw new Error("This figure needs a label and a number on every line.");
  if (chart === "forecast") return buildForecast(points, xTitle, yTitle);
  if (chart === "histogram") {
    if (points.length < 10) throw new Error("Histograms need at least 10 numbers.");
    if (series.length) throw new Error("Histograms can't have groups.");
    return done({
      mark: { type: "bar", tooltip: true },
      encoding: {
        x: { field: "y", type: "quantitative", bin: { maxbins: 12 }, title: yTitle },
        y: { aggregate: "count", type: "quantitative", title: `Number of ${xTitle.toLowerCase()}` },
      },
    });
  }
  const seen = new Set<string>();
  for (const r of points) {
    const key = JSON.stringify([r.x, r.series ?? ""]);
    if (seen.has(key)) throw new Error(`"${r.x}"${r.series ? ` (${r.series})` : ""} is there twice.`);
    seen.add(key);
  }
  const needsGroups = (what: string) => { if (series.length < 2) throw new Error(`${what} need a third column with at least 2 groups.`); };
  const notNegative = (what: string) => { if (points.some((r) => r.y < 0)) throw new Error(`${what} can't show negative numbers.`); };
  const overTime = { field: "x", type: "ordinal", title: xTitle, sort: null, axis: { labelOverlap: true } };
  const amount = { field: "y", type: "quantitative", title: yTitle };
  const byName = { field: "x", type: "nominal", title: xTitle, sort: null };

  const need = (ok: boolean, problem: string) => { if (!ok) throw new Error(problem); };
  const times = new Set(points.map((r) => r.x)).size, full = points.length === times * Math.max(1, series.length);
  const named = { field: "x", type: "nominal", title: xTitle };
  const level = { ...amount, scale: { zero: false } };
  const special = (mark: string, encoding: object) => done({ name: chart, mark: { type: mark, tooltip: true }, encoding });

  switch (chart) {
    case "map":
      need(!series.length && points.length >= 10, "Maps need at least 10 countries and no groups.");
      return special("geoshape", { detail: named, color: amount });
    case "swarm":
      need(!series.length && points.length >= 15, "Dot crowds need at least 15 names and no groups.");
      return special("circle", { detail: named, x: level });
    case "waffle":
      need(!series.length && points.length <= 6 && isWhole(points, yTitle), "Square figures need 2 to 6 shares that add up to 100, and a % in the measure.");
      return special("square", { color: named, theta: amount });
    case "slope":
      need(series.length === 2 && full && times <= 12, "Slope figures need exactly 2 groups, such as two years, and up to 12 names that are in both.");
      return special("line", { x: { field: "series", type: "ordinal", title: null, sort: null }, y: level, detail: named });
    case "stripes":
      need(!series.length && points.length >= 15, "Stripes need at least 15 moments and no groups.");
      return special("rect", { x: overTime, color: amount });
    case "spotlight":
      need(series.length >= 3 && times >= 4, "Spotlights need at least 3 groups, the newest one last, and 4 moments.");
      return special("line", { x: overTime, y: level, color: { ...color, sort: null } });
    case "rank":
      need(series.length >= 3 && full && times >= 3, "Rank figures need 3 to 8 groups, each with a number at every moment.");
      return special("line", { x: overTime, y: amount, color });
    case "treemap":
      need(!series.length && points.length >= 4 && points.length <= 30 && points.every((r) => r.y > 0), "Treemaps need 4 to 30 amounts above zero and no groups.");
      return special("rect", { detail: named, theta: amount });
    case "icons":
      need(!series.length && points.length <= 8 && points.every((r) => r.y >= 0) && points.some((r) => r.y), "People figures need 2 to 8 counts and no groups.");
      return special("point", { detail: named, theta: amount });
    case "bubblemap":
      need(!series.length && points.length >= 3 && points.every((r) => r.y > 0), "Bubble maps need at least 3 countries with amounts above zero and no groups.");
      return special("circle", { detail: named, theta: amount });
    case "rose":
      need(!series.length && points.length >= 5 && points.length <= 24 && points.every((r) => r.y >= 0), "Rose figures need 5 to 24 moments of a cycle, such as months, and no groups.");
      return special("arc", { detail: named, theta: amount });
    case "waterfall": {
      const end = points[points.length - 1].y, sum = points.slice(0, -1).reduce((t, r) => t + r.y, 0);
      need(!series.length && points.length >= 4 && points.length <= 12 && Math.abs(sum - end) <= 0.01 * Math.max(...points.map((r) => Math.abs(r.y))), "Waterfalls need a start, 2 to 10 changes and the end they add up to.");
      return special("bar", { detail: named, y: amount });
    }
    case "calendar":
      need(!series.length && points.length >= 28 && points.every((r) => r.x.length === 10 && isTime(r.x)), "Calendars need at least 28 days, like 2027-01-31, and no groups.");
      return special("rect", { x: overTime, color: amount });
    case "flow":
      need(series.length >= 1 && series.length <= 6 && points.every((r) => r.series && r.y > 0) && times <= 10, "Flows need up to 6 origins as groups, up to 10 destinations, and amounts above zero.");
      return special("trail", { detail: named, theta: amount, color });
    case "pyramid":
      need(series.length === 2 && full && times >= 4 && times <= 21 && points.every((r) => r.y >= 0), "Pyramids need exactly 2 groups, such as men and women, for 4 to 21 ages.");
      return special("bar", { y: named, x: amount, color });
    case "stream":
      need(series.length >= 3 && full && times >= 5 && points.every((r) => r.y >= 0), "Streams need 3 to 8 groups, each with an amount at every one of 5 or more moments.");
      return special("area", { x: overTime, y: amount, color });
    case "ridges":
      need(series.length >= 3 && full && times >= 5, "Ridges need 3 to 8 groups, each with a number at every one of 5 or more moments.");
      return special("area", { x: overTime, y: level, color });
    case "gap":
      need(series.length === 2 && full && times >= 4, "Gap figures need exactly 2 groups, each with a number at every moment.");
      return special("area", { x: overTime, y: level, color });
    case "pie":
      if (series.length) throw new Error("Pie figures can't have groups.");
      notNegative("Pie figures");
      if (points.length > MAX_GROUPS) throw new Error(`Pie figures work with up to ${MAX_GROUPS} slices. Try a bar figure.`);
      return done({
        mark: { type: "arc", innerRadius: 50, tooltip: true },
        encoding: {
          theta: { field: "y", type: "quantitative", title: yTitle, stack: true },
          color: { field: "x", type: "nominal", title: xTitle, sort: null },
        },
      });
    case "bar":
      return done({
        mark: { type: "bar", tooltip: true },
        encoding: { y: byName, x: amount, ...(series.length && { color, yOffset: { field: "series" } }) },
      });
    case "log": {
      if (series.length) throw new Error("Huge-gap figures can't have groups.");
      if (points.some((r) => r.y <= 0)) throw new Error("Huge-gap figures need numbers above zero.");
      const from = Math.floor(Math.log10(Math.min(...points.map((r) => r.y))));
      const to = Math.max(from + 1, Math.ceil(Math.log10(Math.max(...points.map((r) => r.y)))));
      const steps = Array.from({ length: to - from + 1 }, (_, i) => Number(`1e${from + i}`));
      return done({
        encoding: {
          y: byName,
          x: { ...amount, title: yTitle + LOG_NOTE, scale: { type: "log", domain: [steps[0], steps[steps.length - 1]] }, axis: { values: steps, format: "~s" } },
        },
        layer: [
          { mark: { type: "point", size: 130, tooltip: true } },
          { mark: { type: "text", align: "left", dx: 11 }, encoding: { text: { field: "y", type: "quantitative", format: ",~r" } } },
        ],
      });
    }
    case "stacked":
      needsGroups("Stacked figures");
      notNegative("Stacked figures");
      return done({ mark: { type: "bar", tooltip: true }, encoding: { y: byName, x: { ...amount, stack: "zero" }, color } });
    case "dumbbell":
      if (series.length !== 2) throw new Error("Before-and-after figures need a third column with exactly 2 groups.");
      return done({
        encoding: { y: byName, x: { ...amount, scale: { zero: false } } },
        layer: [
          { mark: { type: "line", color: "#b8b8b8", strokeWidth: 3 }, encoding: { detail: { field: "x", type: "nominal" } } },
          { mark: { type: "point", size: 120, tooltip: true }, encoding: { color: { ...color, sort: null } } },
        ],
      });
    case "heatmap":
      needsGroups("Heatmaps");
      return done({
        mark: { type: "rect", tooltip: true },
        encoding: {
          x: { ...overTime, axis: { labelOverlap: true, grid: false } },
          y: { field: "series", type: "nominal", title: null, sort: null },
          color: { ...amount, scale: { range: ["#cce3fd", "#0e3d7e"] }, legend: { title: null } },
        },
      });
    case "area":
      notNegative("Area figures");
      return done({
        mark: { type: "area", opacity: series.length ? 0.85 : 0.35, line: !series.length, tooltip: true },
        encoding: { x: { ...overTime, scale: { type: "point", padding: 0 } }, y: { ...amount, stack: "zero" }, ...(series.length && { color }) },
      });
    case "column":
      return done({
        mark: { type: "bar", tooltip: true },
        encoding: { x: overTime, y: amount, ...(series.length && { color, xOffset: { field: "series" } }) },
      });
    default:
      return done({
        mark: { type: "line", point: true, tooltip: true },
        encoding: { x: overTime, y: { ...amount, scale: { zero: false } }, ...(series.length && { color }) },
      });
  }
}

type Encoding = Record<string, { field?: string; type?: string; title?: string | null; bin?: unknown; stack?: unknown }>;

/** Which figure type a finished figure is. */
export function chartOf(f: { kind: FigureKind; chart_spec: Record<string, unknown> }): ChartType {
  if (f.kind === "forecast") return "forecast";
  const special = specialOf(f);
  if (special) return special;
  const spec = f.chart_spec as { mark?: string | { type?: string }; encoding?: Encoding; layer?: { mark?: { type?: string }; encoding?: Encoding }[] };
  const e = spec.encoding ?? {};
  const mark = typeof spec.mark === "string" ? spec.mark : spec.mark?.type;
  if (e.theta) return "pie";
  if (e.x2) return "timeline";
  // A scatter figure can have uneven steps too. A huge-gap figure has names on its other side.
  if (spec.layer && e.y?.type !== "quantitative" && (e.x as { scale?: { type?: string } } | undefined)?.scale?.type === "log") return "log";
  if (spec.layer) return e.x?.type === "quantitative" && e.y?.type === "quantitative" ? "scatter" : "dumbbell";
  if (mark === "rect") return "heatmap";
  if (mark === "area") return "area";
  if (mark !== "bar") return "line";
  if (e.x?.bin) return "histogram";
  if (e.x?.type === "ordinal") return "column";
  return e.x?.stack ? "stacked" : "bar";
}

/** Turns a finished figure back into what the reporter typed, for editing. */
export function toForm(f: { kind: FigureKind; chart_spec: Record<string, unknown>; data: Record<string, unknown>[] }) {
  const chart = chartOf(f);
  const cells = f.data
    .filter((d) => d.type !== "Projected")
    .map((d) => ("start" in d ? [d.x, d.start, d.end, d.series] : "label" in d ? [d.label, d.x, d.y, d.series] : [d.x, d.y, d.series]).filter((v) => v !== undefined));
  const sep = cells.some((row) => row.some((c) => String(c).includes(","))) ? "; " : ", ";
  const layers = [f.chart_spec, ...((f.chart_spec.layer as Record<string, unknown>[]) ?? [])];
  const titleOf = (field: string) => {
    for (const { encoding } of layers) {
      const hit = Object.values((encoding ?? {}) as Encoding).find((c) => c.field === field && c.title);
      if (hit) return hit.title!;
    }
    return "";
  };
  const counted = chart === "histogram" ? (f.chart_spec.encoding as Encoding).y.title?.replace(/^Number of /, "") : undefined;
  return {
    chart,
    rows: cells.map((row) => row.join(sep)).join("\n"),
    x_title: counted ?? titleOf("x"),
    // A forecast's band is drawn first and carries the title on its lower edge.
    y_title: (titleOf("y") || titleOf("lo")).replace(LOG_NOTE, ""),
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

function buildForecast(rows: Point[], xTitle: string, yTitle: string): BuiltFigure {
  if (rows.some((r) => r.series)) throw new Error("Forecast figures can't have groups.");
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

/** Years and days written in a date. Months are usually spelled out in articles, so they are left out. */
const dateNumbers = (date: string) => { const [y, , d] = date.split("-").map(Number); return d ? [y, d] : [y]; };

/** Numbers in the figure that came from the source (projected values are ours). */
export function reportedNumbers(data: Record<string, unknown>[]): number[] {
  return data.filter((d) => d.type !== "Projected").flatMap((d) =>
    typeof d.start === "string" ? [...dateNumbers(d.start), ...dateNumbers(String(d.end))]
      : typeof d.x === "number" ? [d.x, Number(d.y)] : [Number(d.y)]);
}

const numbersIn = (text: string) =>
  new Set((text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((m) => Number(m.replaceAll(",", ""))));

/** Numbers in the title or summary that are in neither the source nor the figure. */
export function unsupportedClaims(prose: string, data: Record<string, unknown>[], text: string): number[] {
  const known = numbersIn(`${text} ${data.map((d) => d.label ?? d.x).join(" ")}`);
  for (const d of data) for (const v of [d.x, d.y, d.lo, d.hi]) if (typeof v === "number") known.add(Math.abs(v));
  for (const n of reportedNumbers(data)) known.add(Math.abs(n));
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
