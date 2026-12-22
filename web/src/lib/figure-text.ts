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
const HIDDEN = ["to", "tag"];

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
