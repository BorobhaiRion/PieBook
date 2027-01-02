import { TOPICS } from "./topics.ts";
import type { Story } from "./types";

const DAY = 24 * 3600_000;
/** With fewer live stories than this, the page is filled up with the newest ones that have ended. */
const ENOUGH = 9;
const VOTES_TO_LEAD = 3;

/** How much a figure gives a reader to look at. Two values never carry the front page. */
export function richness({ figure, topic }: Story): number {
  const rows = figure?.data ?? [];
  if (rows.length < 3) return 0;
  const groups = new Set(rows.map((r) => r.series)).size;
  // Heatmaps take the most explaining, and a single match is rarely the news of the day.
  const base = groups > 6 || rows.length < 5 ? 1 : groups > 1 ? 3 : 2;
  return topic === "Sport" ? Math.min(base, 1) : base;
}

const byDate = (stories: Story[]) => [...stories].sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));

/** Ended stories to show with the live ones: none on a normal day. From the last month, unless there is nothing else. */
export function fillUp(live: Story[], ended: Story[], now = Date.now()): Story[] {
  if (live.length >= ENOUGH) return [];
  const others = byDate(ended.filter((s) => !live.some((l) => l.id === s.id)));
  const recent = others.filter((s) => now - Date.parse(s.published_at) < 30 * DAY);
  return (live.length || recent.length ? recent : others).slice(0, live.length ? 6 : ENOUGH);
}

/** What "Today in numbers" may use: the last day's stories, or the whole week's when today has too few. At most one of the Digs, which arrive together. */
export function numbersFrom(all: Story[], leadId: number | undefined, tells: (s: Story) => boolean, now = Date.now()) {
  const dig = all.find((s) => s.topic === "Digs" && s.id !== leadId && tells(s));
  const stories = all.filter((s) => s.topic !== "Digs" || s === dig);
  const today = stories.filter((s) => now - Date.parse(s.published_at) < DAY);
  const enough = today.filter((s) => s.id !== leadId && tells(s)).length >= 3;
  return enough ? { stories: today, title: "Today in numbers" } : { stories, title: "The week in numbers" };
}

/**
 * Lays out the front page. The newest creative story leads. Without one, a story with 3 votes or more does; otherwise the
 * richest figure of the newest day.
 * Digs arrive together once a week, so they keep to their own section, which comes after Creative. Otherwise they would fill the news.
 * Two cards from other sections sit under it, next to the side column. No story appears twice.
 * `hidden`: the story whose number readers are guessing, because its headline gives it away.
 */
export function arrangeFront(stories: Story[], hidden?: number) {
  const everything = byDate(stories), shown = everything.filter((s) => s.id !== hidden), news = shown.filter((s) => s.topic !== "Digs");
  const sorted = news.length ? news : shown, digs = news.length ? shown.filter((s) => s.topic === "Digs") : [];
  if (!sorted.length) return { lead: null, beside: [], second: [], latest: [], popular: [], sections: [] };
  const newest = Date.parse(sorted[0].published_at), since = (days: number) => sorted.filter((s) => newest - Date.parse(s.published_at) <= days * DAY);
  // reduce keeps the earlier (newer) story on a tie.
  const best = (from: Story[], rate: (s: Story) => number) => from.reduce((a, s) => (rate(s) > rate(a) ? s : a));

  const favourite = best(since(2), (s) => s.score);
  const lead = sorted.find((s) => s.topic === "Creative") ?? (favourite.score >= VOTES_TO_LEAD ? favourite : best(since(0.5), richness));
  let rest = sorted.filter((s) => s !== lead);
  const take = (chosen: Story[]) => { rest = rest.filter((s) => !chosen.includes(s)); return chosen; };

  // Chosen before the cards, so the best-voted story can't go missing from its own ranking. The lead is not repeated,
  // but it keeps its place: when it is the most upvoted, the list starts at 2. A hidden story keeps its place too.
  const ranking = everything.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  const liked = ranking.map((story, i) => ({ story, rank: i + 1 })).filter(({ story }) => story !== lead && story.id !== hidden).slice(0, 5);
  const popular = liked.length >= 3 ? liked : [];
  take(popular.map((p) => p.story));

  const beside: Story[] = [];
  for (const s of [...rest.filter((r) => richness(r) > 0), ...rest]) {
    if (beside.length < 2 && s.topic !== lead.topic && !beside.some((b) => b.topic === s.topic)) beside.push(s);
  }
  take(beside);
  if (beside.length < 2) beside.push(...take(rest.slice(0, 2 - beside.length)));

  const second = take(rest.slice(0, 3));
  const latest = take(rest.slice(0, 5));

  rest = [...rest, ...digs.filter((s) => !popular.some((p) => p.story === s))];
  // Every section with something left: its newest figure, then up to three more headlines. Creative and Digs first, then the menu's order.
  const early = (t: { name: string }) => Number(t.name === "Creative" || t.name === "Digs");
  const sections = [...TOPICS].sort((a, b) => early(b) - early(a)).map((t) => ({ topic: t.name as string, items: rest.filter((s) => s.topic === t.name).slice(0, 4) })).filter((s) => s.items.length);
  return { lead, beside, second, latest, popular, sections };
}
