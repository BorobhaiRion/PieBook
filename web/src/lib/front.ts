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

/** Ended stories to show with the live ones: none on a full day. From the last week, unless there is nothing else. */
export function fillUp(live: Story[], ended: Story[], now = Date.now()): Story[] {
  if (live.length >= ENOUGH) return [];
  const others = byDate(ended.filter((s) => !live.some((l) => l.id === s.id)));
  const week = others.filter((s) => now - Date.parse(s.published_at) < 7 * DAY);
  return (live.length || week.length ? week : others).slice(0, live.length ? 6 : ENOUGH);
}

/**
 * Lays out the front page. A story with 3 votes or more leads; otherwise the richest figure of the newest day does.
 * Two cards from other sections sit under it, next to the side column. No story appears twice.
 */
export function arrangeFront(stories: Story[]) {
  const sorted = byDate(stories);
  if (!sorted.length) return { lead: null, beside: [], second: [], latest: [], popular: [], sections: [], more: [] };
  const newest = Date.parse(sorted[0].published_at), since = (days: number) => sorted.filter((s) => newest - Date.parse(s.published_at) <= days * DAY);
  // reduce keeps the earlier (newer) story on a tie.
  const best = (from: Story[], rate: (s: Story) => number) => from.reduce((a, s) => (rate(s) > rate(a) ? s : a));

  const favourite = best(since(2), (s) => s.score);
  const lead = favourite.score >= VOTES_TO_LEAD ? favourite : best(since(0.5), richness);
  let rest = sorted.filter((s) => s !== lead);
  const take = (chosen: Story[]) => { rest = rest.filter((s) => !chosen.includes(s)); return chosen; };

  const beside: Story[] = [];
  for (const s of [...rest.filter((r) => richness(r) > 0), ...rest]) {
    if (beside.length < 2 && s.topic !== lead.topic && !beside.some((b) => b.topic === s.topic)) beside.push(s);
  }
  take(beside);
  if (beside.length < 2) beside.push(...take(rest.slice(0, 2 - beside.length)));

  const second = take(rest.slice(0, 3));
  const liked = rest.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
  const popular = liked.length >= 3 ? take(liked) : [];
  const latest = take(rest.slice(0, 5));

  const byTopic = new Map<string, Story[]>();
  for (const s of rest) {
    const list = byTopic.get(s.topic) ?? [];
    if (list.length < 3) byTopic.set(s.topic, [...list, s]);
  }
  // A section needs a full row; stories from thinner topics share one at the end.
  const sections = [...byTopic].map(([topic, items]) => ({ topic, items })).filter((s) => s.items.length === 3);
  const more = rest.filter((s) => byTopic.get(s.topic)!.length < 3).slice(0, 6);
  return { lead, beside, second, latest, popular, sections, more };
}
