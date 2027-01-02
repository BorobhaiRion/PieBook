/** The daily "Which is higher?" game, made from figures the site already has. The same for every reader on a day. */
import { chartOf } from "./figure.ts";
import { namedRow } from "./figure-look.ts";
import { figureMeasure, writtenLabel } from "./figure-text.ts";
import type { Story } from "./types";

export type Question = { story: number; subject: string; choices: [Choice, Choice] };
export type Choice = { label: string; value: number };

export const ROUNDS = 5, FEWEST = 3;
/** Suffering is not a game: no war, health, disasters or refugees, whatever section they were filed under. */
const FAIR_TOPICS = ["Economy", "Science & tech", "Sport", "Society", "Politics", "Digs"];
const GRAVE = /death|dead|die[sd]?\b|dying|kill|murder|homicid|suicid|refugee|displace|asylum|victim|abuse|rape|assault|violen|injur|wound|casualt|disease|cancer|infect|outbreak|poverty|hunger|famine|starv|bomb|attack|\bwars?\b|conflict|hostage|slave|traffick|disaster|earthquake|flood|crash/i;

export const fairGame = ({ topic, title, summary }: Pick<Story, "topic" | "title" | "summary">) => FAIR_TOPICS.includes(topic) && !GRAVE.test(`${title} ${summary}`);

/** Small repeatable random numbers. */
function dice(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5 | 0;
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
}

type Row = { x: string; y: number; series?: string; type?: string };

function questionsFrom(story: Story, roll: () => number): Question[] {
  const { figure, title } = story;
  if (!figure || !fairGame(story)) return [];
  const chart = chartOf(figure), measure = figureMeasure(figure);
  let rows = (figure.data as Row[]).filter((r) => r.type !== "Projected");
  if (!measure || rows.some((r) => r.series || typeof r.y !== "number")) return [];
  let subject = measure;
  if (chart === "line" || chart === "forecast") {
    // "EU inflation falls to 3.7%": what comes before the verb is what the line measures.
    const about = title.match(/^(.{3,60}?) (?:rises to|falls to|holds at) /)?.[1];
    const unit = measure.match(/\([^)]*\)$/)?.[0];
    if (!about) return [];
    subject = unit ? `${about} ${unit}` : about;
    rows = rows.slice(0, -1); // the headline gives the newest value away
  } else if (chart === "bar" && rows.length >= 4) {
    const told = namedRow(title, rows.map((r) => r.x));
    rows = rows.filter((r) => r.x !== told);
  } else return [];

  const spread = Math.max(...rows.map((r) => r.y)) - Math.min(...rows.map((r) => r.y));
  const pairs = rows.flatMap((a, i) => rows.slice(i + 1).map((b) => [a, b] as const))
    // Too close to know is a coin toss, not a question.
    .filter(([a, b]) => a.x !== b.x && spread > 0 && Math.abs(a.y - b.y) >= spread * 0.15);
  const out: Question[] = [], used = new Set<string>();
  while (pairs.length && out.length < ROUNDS) {
    const [a, b] = pairs.splice(Math.floor(roll() * pairs.length), 1)[0];
    if (used.has(a.x) || used.has(b.x)) continue;
    used.add(a.x).add(b.x);
    const choices = [a, b].map((r) => ({ label: writtenLabel(r.x), value: r.y })) as [Choice, Choice];
    // Dates stay in order. Names may come either way round, because rankings list the largest first.
    out.push({ story: story.id, subject, choices: chart === "bar" && roll() < 0.5 ? [choices[1], choices[0]] : choices });
  }
  return out;
}

/** Takes turns between stories, so one figure doesn't fill the game. Empty when there are too few good questions. */
export function makeQuiz(stories: Story[], day: string): Question[] {
  const sets = stories.map((s) => questionsFrom(s, dice(`${day}/${s.id}`))).filter((q) => q.length);
  const turns = Array.from({ length: ROUNDS }, (_, i) => sets.flatMap((q) => q.slice(i, i + 1))).flat().slice(0, ROUNDS);
  return turns.length >= FEWEST ? turns : [];
}
