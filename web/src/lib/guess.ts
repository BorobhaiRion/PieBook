/** "Guess the number": a slider, the real value, and what other readers thought. Everything here is plain arithmetic, shared by the page and the desk. */
import type { Story } from "./types";
import { fairGame } from "./quiz.ts";
import { figureMeasure, writtenLabel } from "./figure-text.ts";

/** What a reader gets before guessing. The answer and the story stay in the database. */
export type Guess = { id: number; question: string; low: number; high: number; step: number; unit: string; day: string };
/** How many readers chose each place on the slider. Null while there are too few. */
export type Counts = Record<string, number> | null;
export type GuessResult = { answer: number; counts: Counts; story: { id: number; title: string } };
export type PastGuess = Guess & { answer: number; counts: NonNullable<Counts>; story_id: number };

/** 0.1 + 0.2 without the crumbs. */
const tidy = (n: number) => Number(n.toPrecision(12));
export const valueAt = (g: Pick<Guess, "low" | "step">, slot: number) => tidy(g.low + slot * g.step);

/** "40%", "$1.2 million", "−5°C", "1,200 people". */
export function withUnit(value: number, unit: string): string {
  const size = Math.abs(value).toLocaleString("en-GB", { maximumFractionDigits: 2 }), minus = value < 0 ? "−" : "";
  const [, currency, rest] = unit.match(/^([$€£৳]?)\s*(.*)$/)!;
  return `${minus}${currency}${size}${rest ? (/^[%°]/.test(rest) ? rest : ` ${rest}`) : ""}`;
}

const spread = (counts: NonNullable<Counts>) => Object.entries(counts).map(([slot, n]) => [Number(slot), n] as const).sort((a, b) => a[0] - b[0]);
export const guessTotal = (counts: NonNullable<Counts>) => spread(counts).reduce((sum, [, n]) => sum + n, 0);

/** The middle guess: half chose less, half more. A few wild or dishonest guesses don't move it, as they would an average. */
export function middleGuess(g: Pick<Guess, "low" | "step">, counts: NonNullable<Counts>): number {
  const half = guessTotal(counts) / 2;
  let seen = 0;
  for (const [slot, n] of spread(counts)) if ((seen += n) >= half) return valueAt(g, slot);
  return g.low;
}

/** The share of readers whose guess was further from the truth, 0 to 100. */
export function closerThan(g: Pick<Guess, "low" | "step">, counts: NonNullable<Counts>, mine: number, answer: number): number {
  const off = Math.abs(mine - answer);
  const worse = spread(counts).reduce((sum, [slot, n]) => sum + (Math.abs(valueAt(g, slot) - answer) > off + 1e-9 ? n : 0), 0);
  return Math.round((worse / guessTotal(counts)) * 100);
}

/** How far off a guess is, in words. A tenth of the slider counts as close. */
export function verdict(g: Pick<Guess, "low" | "high" | "step">, mine: number, answer: number): "exact" | "close" | "low" | "high" {
  const off = Math.abs(mine - answer);
  return off <= g.step / 2 + 1e-9 ? "exact" : off <= (g.high - g.low) / 10 ? "close" : mine < answer ? "low" : "high";
}

const NICE = [1, 2, 2.5, 5, 10];
/** The next round number up: 1, 2, 2.5 or 5 with zeros. */
export function roundUp(n: number): number {
  const scale = 10 ** Math.floor(Math.log10(n));
  return tidy(NICE.find((m) => m * scale >= n * (1 - 1e-9))! * scale);
}

/** A slider to start from. Shares go to 100. The rest ends well past the answer, at a place that varies, so its position gives nothing away. */
export function suggestSlider(answer: number, unit: string, seed = 0): Pick<Guess, "low" | "high" | "step"> {
  if (/^%/.test(unit) && answer >= 0 && answer <= 100) return { low: 0, high: 100, step: 1 };
  const reach = roundUp((Math.abs(answer) || 1) * [1.4, 2.2, 3.1][seed % 3]);
  const low = answer < 0 ? -reach : 0;
  return { low, high: reach, step: tidy((reach - low) / 100) };
}

/** Why a slider can't be used, or null. The database checks the same. */
export function sliderProblem({ low, high, step }: Pick<Guess, "low" | "high" | "step">, answer: number): string | null {
  if (![low, high, step].every(Number.isFinite) || step <= 0 || high <= low) return "The slider needs a start, a higher end and a step.";
  const steps = (high - low) / step;
  if (Math.abs(steps - Math.round(steps)) > 1e-6) return "The step must fit the slider a whole number of times.";
  if (steps < 9.999 || steps > 100.001) return "The slider needs 10 to 100 steps. Make the step larger or smaller.";
  if (answer < low || answer > high) return "The answer has to be on the slider.";
  return null;
}

/** Does the question say the number it asks for? */
export const tellsAnswer = (question: string, answer: number) =>
  (question.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).some((n) => Number(n.replaceAll(",", "")) === Math.abs(answer));

export type Candidate = { id: number; title: string; measure: string; unit: string; values: { label: string; value: number }[] };
/** Stories a question can be about, with the numbers their figure shows. */
export function candidates(stories: Story[]): Candidate[] {
  return stories.flatMap((s) => {
    const rows = (s.figure?.data ?? []) as { x?: unknown; y?: unknown; series?: string; type?: string }[];
    if (!s.figure || !fairGame(s) || rows.some((r) => typeof r.y !== "number" || r.x === undefined)) return [];
    const measure = figureMeasure(s.figure) ?? "";
    const values = rows.filter((r) => r.type !== "Projected").map((r) => ({ label: [r.series, writtenLabel(String(r.x))].filter(Boolean).join(", "), value: r.y as number }));
    const scale = measure.match(/\b(thousand|million|billion|trillion)\b/i)?.[0].toLowerCase() ?? "";
    const unit = /%/.test(measure) ? "%" : [/US dollars?|\bUSD\b/i.test(measure) ? "$" : "", scale].filter(Boolean).join(" ");
    return values.length ? [{ id: s.id, title: s.title, measure, unit, values: values.length > 60 ? values.slice(-60) : values }] : [];
  });
}
