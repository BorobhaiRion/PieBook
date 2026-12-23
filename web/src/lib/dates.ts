/** "14 minutes ago", "3 days ago" for as long as a story is news, then a plain date. Times are UTC so every reader sees the same. */
export function newsTime(iso: string, now: number = Date.now()): string {
  const then = Date.parse(iso);
  const minutes = Math.floor((now - then) / 60_000);
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (minutes < 1) return "Just now";
  if (minutes < 60) return ago(minutes, "minute");
  if (minutes < 24 * 60) return ago(Math.floor(minutes / 60), "hour");
  const days = Math.floor(minutes / (24 * 60));
  return days < 7 ? ago(days, "day") : longDate(iso);
}

export const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
