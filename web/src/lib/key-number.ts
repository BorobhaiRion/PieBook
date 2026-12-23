/** The one number a story is about, for showing it large: only when the headline has it and the figure proves it. */
import { chartOf } from "./figure.ts";
import { figureMeasure, writtenLabel } from "./figure-text.ts";
import type { Story } from "./types";

type Told = Pick<Story, "title" | "figure">;
export type KeyNumber = { text: string; value: number; label: string };

const SCALES: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const NUMBER = /(?<![\p{L}\d.,])([$€£৳]?)(\d[\d,]*(?:\.\d+)?)(?:\s?(%|percent|°C)|[\s-](thousand|million|billion|trillion|km\/h))?(?![\p{L}\d])/giu;
type Row = { x: string; y: number; series?: string; type?: string };

const reported = (figure: Story["figure"]) =>
  ((figure?.data ?? []) as Row[]).filter((r) => r.type !== "Projected" && typeof r.y === "number" && r.x !== undefined);

/**
 * The headline without its number, where nothing is lost: "Ukraine had the most deaths in November 2026", from "..., at 4,696".
 * Otherwise the whole headline. "3.7%" over "EU inflation falls" would say it fell by that much, when it fell to it.
 */
function without(title: string, from: number, to: number): string {
  const before = title.slice(0, from).trim(), after = title.slice(to).trim();
  const trimmed = before.replace(/\s*[,:;(]\s*(?:at|magnitude)?\s*$/i, "");
  const label = !before ? after : trimmed !== before && trimmed.split(/\s+/).length >= 2 ? trimmed : title;
  return label && label[0].toUpperCase() + label.slice(1);
}

export function keyNumber({ title: raw, figure }: Told): KeyNumber | null {
  const rows = reported(figure);
  if (!rows.length) return null;
  const title = raw.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\u2011/g, "-");
  const values = rows.map((r) => r.y);
  // An early point of a long line can equal a number by chance: "won by 9 wickets", 9 runs after two overs.
  const telling = [Math.max(...values), Math.min(...values), values[0], values[values.length - 1]].map(Math.abs);
  for (const m of title.matchAll(NUMBER)) {
    const [whole, currency, digits, mark, word] = m;
    const value = Number(digits.replaceAll(",", "")), scale = SCALES[word?.toLowerCase()] ?? 1;
    if (!currency && !mark && !word && !digits.includes(",") && Number.isInteger(value) && value >= 1900 && value <= 2100) continue; // a year
    const shown = telling.find((v) => v === value || v === value * scale);
    if (shown === undefined) continue;
    const text = `${currency}${digits}${mark ? (/percent/i.test(mark) ? "%" : mark) : word ? ` ${word}` : ""}`;
    return { text, value: rows.find((r) => Math.abs(r.y) === shown)!.y, label: without(title, m.index, m.index + whole.length) };
  }
  return null;
}

const say = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

/** What to set the number against, worked out from the figure's own rows. */
export function numberContext({ title, figure }: Told): string | null {
  const key = keyNumber({ title, figure });
  if (!key || !figure) return null;
  const rows = reported(figure), chart = chartOf(figure);
  if (rows.some((r) => r.series)) return figureMeasure(figure);
  const at = rows.findIndex((r) => r.y === key.value);
  if (["line", "forecast", "column"].includes(chart) && at === rows.length - 1 && at > 0) {
    const before = rows[at - 1], way = key.value > before.y ? "up from" : key.value < before.y ? "down from" : "the same as";
    return way === "the same as" ? `the same as in ${writtenLabel(before.x)}` : `${way} ${say(before.y)}, ${/^\d/.test(before.x) ? `in ${writtenLabel(before.x)}` : before.x.toLowerCase()}`;
  }
  if (chart === "bar" && key.value > 0) {
    const next = rows.filter((r) => r.y < key.value).sort((a, b) => b.y - a.y)[0];
    if (rows.every((r) => r.y <= key.value) && next && next.y > 0 && rows.length > 2) {
      const times = key.value / next.y;
      return times >= 1.5 ? `${times >= 10 ? Math.round(times) : Math.round(times * 10) / 10} times the next highest: ${next.x}, ${say(next.y)}` : `${times < 1.1 ? "just " : ""}ahead of ${next.x}, ${say(next.y)}`;
    }
    if (rows.length === 2) return `against ${say(rows[1 - at].y)}: ${rows[1 - at].x}`;
  }
  return figureMeasure(figure);
}
