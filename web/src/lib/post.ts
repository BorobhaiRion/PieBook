/** "Today's post": what a moderator puts on Facebook, WhatsApp and elsewhere. PieBook never posts by itself. */
import { richness } from "./front.ts";
import type { Story } from "./types";

const HERE = /bangladesh|dhaka|rohingya|\btaka\b/i;
export const aboutBangladesh = (s: Pick<Story, "title" | "summary">) => HERE.test(`${s.title} ${s.summary}`);

/** The best three to post: Bangladesh first, then votes and how much the figure shows. From the last three days when there are enough. */
export function bestToPost(stories: Story[], now = Date.now()): Story[] {
  const drawn = stories.filter((s) => s.figure && !s.is_sample);
  const fresh = drawn.filter((s) => now - Date.parse(s.published_at) < 3 * 86_400_000);
  const rate = (s: Story) => (aboutBangladesh(s) ? 5 : 0) + Math.max(-3, Math.min(s.score, 3)) + richness(s);
  return [...(fresh.length >= 3 ? fresh : drawn)].sort((a, b) => rate(b) - rate(a) || Date.parse(b.published_at) - Date.parse(a.published_at)).slice(0, 3);
}

/** The first sentence or two, without the credit line that ends many summaries. */
export function opening(summary: string, longest = 220): string {
  const sentences = summary.replace(/\s*Data: .*$/, "").match(/.+?[.!?](?=\s+[\p{Lu}\d“"]|$)/gu) ?? [summary];
  let out = sentences[0].trim();
  for (const s of sentences.slice(1)) { if (`${out} ${s.trim()}`.length > longest) break; out += ` ${s.trim()}`; }
  return out;
}

export const englishCaption = (s: Pick<Story, "title" | "summary" | "source_name">, link: string) => `${s.title}\n\n${opening(s.summary)}\n\nSource: ${s.source_name}\nSee the figure: ${link}`;
export const questionCaption = (question: string, link: string) => `${question}\n\nWrite your guess in the comments before you look.\n\nThe real number: ${link}`;

/** Numbers in a Bangla draft that the English does not have. Bangla digits count as the same numbers. */
export function strayNumbers(draft: string, source: string): string[] {
  const read = (text: string) => (text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6)).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => String(Number(n.replaceAll(",", ""))));
  const known = new Set(read(source));
  return [...new Set(read(draft))].filter((n) => !known.has(n));
}
