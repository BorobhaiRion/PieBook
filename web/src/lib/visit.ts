export type VisitSource = "search" | "social" | "direct" | "other" | "inside";

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|yandex|baidu|startpage|qwant|naver)\.|^search\.brave\.com$/;
const SOCIAL = /(^|\.)(facebook|instagram|threads|twitter|linkedin|reddit|tiktok|youtube|pinterest|whatsapp|telegram|quora|tumblr)\.|^(t\.co|x\.com|lnkd\.in|t\.me|fb\.me|bsky\.app|l\.messenger\.com)$/;

/** Put on every link PieBook hands out. Most visits from WhatsApp and other apps don't say where they came from. */
export const sharedLink = (address: string) => `${address}${address.includes("?") ? "&" : "?"}from=share`;

/** Sorts the page someone came from into a few groups. The address itself is never kept. `search`: what follows the "?" in this page's address. */
export function visitSource(referrer: string, here: string, search = ""): VisitSource {
  const asked = new URLSearchParams(search);
  if (asked.get("from") === "share" || asked.has("fbclid")) return "social"; // Facebook adds its own mark
  if (!referrer) return "direct";
  let host: string;
  try { host = new URL(referrer).hostname.toLowerCase(); } catch { return "other"; }
  // Android apps give their name instead of a web address.
  if (referrer.startsWith("android-app:")) return host.includes("google") ? "search" : "social";
  if (host === here) return "inside";
  return SOCIAL.test(host) ? "social" : SEARCH.test(host) ? "search" : "other";
}

/** Pages behind a sign-in are the newsroom at work, not readers. */
export const isReaderPage = (path: string) => !/^\/(account|admin|moderate|submit|write|login)(\/|$)/.test(path);

/** The pages only moderators and admins open. Their devices are left out of every count. */
export const isStaffPage = (path: string) => /^\/(admin|moderate)(\/|$)/.test(path);

/**
 * What this device should tell the reader count, and what it should remember: "2026-12 24" is the month it was counted in, and on which day.
 * "new" once a month, "again" once more when it comes back on another day of that month.
 */
export function readerCount(kept: string | null, today: string): { count: "new" | "again" | null; keep: string } {
  const [month, day] = [today.slice(0, 7), today.slice(8, 10)];
  const [, was, on, again] = kept?.match(/^(\d{4}-\d\d) (\d\d)( again)?$/) ?? [];
  if (was !== month) return { count: "new", keep: `${month} ${day}` };
  if (again || on === day) return { count: null, keep: kept! };
  return { count: "again", keep: `${kept} again` };
}
