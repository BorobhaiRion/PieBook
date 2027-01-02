/** "Today's post": what a moderator puts on Facebook, WhatsApp and elsewhere. PieBook never posts by itself. */
import { richness } from "./front.ts";
import { fairGame } from "./quiz.ts";
import { INSTAGRAM } from "./social.ts";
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

/** The words for Facebook. The link is kept apart, for the first comment: posts with a link in them seem to reach fewer people. */
export const englishCaption = (s: Pick<Story, "title" | "summary" | "source_name">) => `${s.title}\n\n${opening(s.summary)}\n\nSource: ${s.source_name}\nThe link is in the first comment.`;
export const questionCaption = (question: string) => `${question}\n\nWrite your guess in the comments before you look. The link to the real number is in the first comment.`;
export const banglaCaption = (draft: string, asks: boolean) =>
  asks ? `${draft}\n\nদেখার আগে কমেন্টে আপনার অনুমান লিখুন। আসল সংখ্যার লিংক প্রথম কমেন্টে।` : `${draft}\n\nলিংক প্রথম কমেন্টে।`;
export const firstComment = (link: string, asks: boolean) => (asks ? `আসল সংখ্যা দেখুন / See the real number: ${link}` : `পুরো চিত্র দেখুন / See the figure: ${link}`);

const TAGS: Record<string, string> = {
  World: "#WorldNews", Politics: "#Politics", "War & conflict": "#WorldNews", Economy: "#Economy", "Climate & disasters": "#Climate",
  Health: "#Health", "Science & tech": "#Technology", Society: "#Society", Sport: "#Sport", Creative: "#Facts", Digs: "#FunFacts",
};
export type Told = { title: string; /** The first sentences, the source and the section. A question has none of them. */ about?: { detail: string; source: string; topic: string; light: boolean } };
export const toldBy = (s: Pick<Story, "title" | "summary" | "source_name" | "topic">): Told =>
  ({ title: s.title, about: { detail: opening(s.summary), source: s.source_name, topic: s.topic, light: fairGame(s) } });

/**
 * Bangla first, once there is a draft, then English, a question to answer, the source and the way to the website.
 * Links can't be tapped in a caption but usernames can, so it points at the profile, which has the link.
 */
export function instagramCaption({ title, about }: Told, bangla = ""): string {
  const parts = about
    ? [bangla, title, about.detail, about.light && "কোন সংখ্যাটা আপনাকে অবাক করল? কমেন্টে লিখুন।\nWhich number surprised you? Tell us in the comments.", `Data: ${about.source}\nFull story: tap @${INSTAGRAM}, then the link in bio.`, `#PieBook #Bangladesh #বাংলাদেশ ${TAGS[about.topic] ?? "#News"}`]
    : [bangla, title, "দেখার আগে কমেন্টে আপনার অনুমান লিখুন।\nWrite your guess in the comments before you look.", `The real number: tap @${INSTAGRAM}, then the link in bio.`, "#PieBook #Bangladesh #বাংলাদেশ #GuessTheNumber"];
  return parts.filter(Boolean).join("\n\n");
}

/** Numbers in a Bangla draft that the English does not have. Bangla digits count as the same numbers. */
export function strayNumbers(draft: string, source: string): string[] {
  const read = (text: string) => (text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6)).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => String(Number(n.replaceAll(",", ""))));
  const known = new Set(read(source));
  return [...new Set(read(draft))].filter((n) => !known.has(n));
}
