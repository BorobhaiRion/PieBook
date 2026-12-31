/** A summary often ends by crediting its data: "… Data: World Bank (CC BY 4.0)." Readers get that apart from the story itself. */
export function partsOf(summary: string): { text: string; credit: string } {
  const at = summary.search(/(?<=[.!?”"’)])\s+Data: (?=\S)/);
  return at < 1 ? { text: summary, credit: "" } : { text: summary.slice(0, at), credit: summary.slice(at).trim() };
}

/** The opening sentences that fit where search engines and apps show about 160 characters. */
export function shortly(summary: string, most = 160): string {
  const { text } = partsOf(summary);
  if (text.length <= most) return text;
  const start = text.slice(0, most + 1);
  const end = Math.max(...[...start.matchAll(/[.!?](?=\s+\p{Lu})/gu)].map((m) => m.index + 1), 0);
  return end >= 60 ? text.slice(0, end) : `${start.slice(0, start.lastIndexOf(" ", most - 1)).replace(/[,;:–-]+$/, "")}…`;
}
