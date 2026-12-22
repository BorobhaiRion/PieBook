export type VisitSource = "search" | "social" | "direct" | "other" | "inside";

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|yandex|baidu|startpage|qwant|naver)\.|^search\.brave\.com$/;
const SOCIAL = /(^|\.)(facebook|instagram|threads|twitter|linkedin|reddit|tiktok|youtube|pinterest|whatsapp|telegram|quora|tumblr)\.|^(t\.co|x\.com|lnkd\.in|t\.me|fb\.me|bsky\.app|l\.messenger\.com)$/;

/** Sorts the page someone came from into a few groups. The address itself is never kept. */
export function visitSource(referrer: string, here: string): VisitSource {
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
