/**
 * Only pages of this site may follow a sign-in. Browsers drop tabs and line breaks from an address and
 * read a backslash as a slash, so "/<tab>/evil.example" would open another site.
 */
export function safeNext(next: unknown, fallback = "/"): string {
  if (typeof next !== "string" || !/^\/(?!\/)/.test(next) || /[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  const here = "https://piebook.invalid";
  return URL.canParse(next, here) && new URL(next, here).origin === here ? next : fallback;
}

/** A full web address with only one reading: no backslashes, spaces or user names. */
export const isPlainLink = (url: string) =>
  /^https?:\/\/[^\\\s@]+$/i.test(url.split(/[?#]/)[0]) && !/[\\\s]/.test(url) && URL.canParse(url);
