/** Words around a figure: what it measures, and the same data as a table. */
import type { Figure } from "./types";

type Channel = { field?: string; type?: string; title?: string | null };
type Spec = { encoding?: Record<string, Channel>; layer?: Spec[] };

function channels(spec: Spec): [string, Channel][] {
  return [...Object.entries(spec.encoding ?? {}), ...(spec.layer ?? []).flatMap(channels)];
}

/** The channel that carries the figure's number. Scatter figures have two; the upright one leads. */
function measureChannel(figure: { chart_spec: Record<string, unknown> }): [string, Channel] | undefined {
  const all = channels(figure.chart_spec as Spec).filter(([, c]) => c.type === "quantitative" && c.title);
  return ["y", "x", "theta", "color"].flatMap((name) => all.filter(([n]) => n === name))[0];
}

/** The measure and its unit, taken from the number axis: "Inflation (% per year)". */
export const figureMeasure = (figure: Figure): string | null => measureChannel(figure)?.[1].title ?? null;

const EXTRA: Record<string, string> = { lo: "Low estimate", hi: "High estimate", type: "Kind", series: "Group", start: "Start", end: "End", label: "Name" };
// Only there to help the drawing.
const HIDDEN = ["to", "tag", "tag_r", "tag_l", "tag_b"];

export function figureTable(figure: Figure): { columns: string[]; rows: string[][] } {
  const titles = new Map<string, string>();
  for (const [, c] of channels(figure.chart_spec as Spec)) {
    if (c.field && c.title && !titles.has(c.field) && !(c.field in EXTRA)) titles.set(c.field, c.title);
  }
  // Skip the repeated point that joins a forecast's two lines.
  const data = figure.data.filter((d, i) => !(d.type === "Projected" && figure.data[i - 1]?.type === "Actual"));
  const keys = [...new Set(data.flatMap((d) => Object.keys(d)))].filter((k) => !HIDDEN.includes(k));
  const label = (k: string) => titles.get(k) ?? EXTRA[k] ?? k[0].toUpperCase() + k.slice(1);
  return {
    columns: keys.map(label),
    rows: data.map((d) =>
      keys.map((k) => (typeof d[k] === "number" ? (d[k] as number).toLocaleString("en-GB", { maximumFractionDigits: 6 }) : String(d[k] ?? ""))),
    ),
  };
}

const MONTH = /^\d{4}-\d{2}$/, DAY = /^\d{4}-\d{2}-\d{2}$/, WHEN = /^\d{4}(-(\d{2}(-\d{2})?|Q[1-4]))?$/;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-10" as "October 2026". Other labels stay as they are. */
export const writtenLabel = (label: string) => (MONTH.test(label) ? `${MONTHS[Number(label.slice(5)) - 1]} ${label.slice(0, 4)}` : String(label));
const PART = (from: number, to: number) => `+slice(datum.value, ${from}, ${to})`;
const DATE = `utc(${PART(0, 4)}, ${PART(5, 7)} - 1, ${PART(8, 10)} || 1)`;

/**
 * The figure as it is drawn. Leaves out axis titles that only repeat what the labels say, like "Country"
 * beside a list of countries, and writes "2024-12" as "Dec 2024". The stored figure keeps both.
 */
export function readableSpec(figure: Pick<Figure, "chart_spec" | "data">): Record<string, unknown> {
  const spec = withoutMeasureTitle(figure.chart_spec) as Spec;
  for (const [name, c] of channels(spec)) {
    if (!["x", "y", "color"].includes(name) || !c.field || !["nominal", "ordinal"].includes(c.type ?? "")) continue;
    const labels = figure.data.map((d) => String(d[c.field!] ?? ""));
    // Bare numbers such as "18–24" still need their title.
    if (labels.every((l) => /\p{L}{2}/u.test(l) || WHEN.test(l))) {
      // Only off the drawing: the box that opens on hover still says "Year".
      const guide = name === "color" ? "legend" : "axis", old = (c as Record<string, object | null | undefined>)[guide];
      if (old !== null) (c as Record<string, object>)[guide] = { ...old, title: null };
    }
    if (name === "x" && labels.length) {
      const format = labels.every((l) => MONTH.test(l)) ? "%b %Y" : labels.every((l) => DAY.test(l)) ? "%-d %b" : null;
      if (format) (c as { axis?: object }).axis = { ...(c as { axis?: object }).axis, labelExpr: `utcFormat(${DATE}, '${format}')` };
    }
  }
  // Only some dots have a name, and each name has its own side. Without this, the rest would read "undefined".
  // Added here because the database refuses figures that carry conditions of their own.
  for (const layer of (spec.layer ?? []) as (Spec & { transform?: object[] })[]) {
    const field = layer.encoding?.text?.field;
    if (field && /^tag(_[a-z])?$/.test(field)) layer.transform = [{ filter: `isValid(datum.${field})` }];
  }
  // Dots on every point turn a long line into a string of beads. They stay unseen, and larger, so the pointer finds them easily.
  const mark = (spec as { mark?: { type?: string; point?: unknown } }).mark;
  const x = (spec.encoding?.x?.field ?? "") as string;
  if (mark?.type === "line" && mark.point === true && new Set(figure.data.map((d) => d[x])).size > 24) mark.point = { opacity: 0, size: 250 };
  return spec as Record<string, unknown>;
}

/** Moves the number axis's title out of the drawing, because the page prints it above the figure. */
export function withoutMeasureTitle(spec: Record<string, unknown>): Record<string, unknown> {
  const copy = structuredClone(spec) as Spec;
  const measure = measureChannel({ chart_spec: spec });
  for (const [name, c] of channels(copy)) {
    if (name === measure?.[0] && c.type === "quantitative" && (name === "x" || name === "y")) {
      const axis = (c as { axis?: object | null }).axis;
      if (axis !== null) (c as { axis?: object }).axis = { ...axis, title: null };
    }
  }
  return copy as Record<string, unknown>;
}
