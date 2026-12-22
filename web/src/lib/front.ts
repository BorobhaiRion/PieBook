import type { Story } from "./types";

const DAY = 24 * 3600_000;

/**
 * Lays out the front page. The lead is the best-voted story from the newest two days
 * (the newest one when nothing has votes). Two cards sit under it, next to the side column.
 * No story appears twice.
 */
export function arrangeFront(stories: Story[]) {
  const byDate = [...stories].sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  if (!byDate.length) return { lead: null, beside: [], second: [], latest: [], sections: [], more: [] };

  const cutoff = Date.parse(byDate[0].published_at) - 2 * DAY;
  // reduce keeps the earlier (newer) story on a tie.
  const lead = byDate
    .filter((s) => Date.parse(s.published_at) >= cutoff)
    .reduce((best, s) => (s.score > best.score ? s : best));

  const rest = byDate.filter((s) => s !== lead);
  const beside = rest.slice(0, 2);
  const second = rest.slice(2, 5);
  const latest = rest.slice(5, 10);

  const byTopic = new Map<string, Story[]>();
  for (const s of rest.slice(10)) {
    const list = byTopic.get(s.topic) ?? [];
    if (list.length < 3) byTopic.set(s.topic, [...list, s]);
  }
  // A section needs a full row; stories from thinner topics share one at the end.
  const sections = [...byTopic].map(([topic, items]) => ({ topic, items })).filter((s) => s.items.length === 3);
  const more = rest.slice(10).filter((s) => byTopic.get(s.topic)!.length < 3).slice(0, 6);
  return { lead, beside, second, latest, sections, more };
}
