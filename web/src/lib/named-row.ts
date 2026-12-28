/** The row the headline is about: the one it names first. Null when it names none, or when there is nothing to pick from. */
export function namedRow(title: string, labels: string[]): string | null {
  const names = [...new Set(labels)];
  if (!title || names.length < 3) return null;
  let first: { label: string; at: number } | null = null;
  for (const label of names) {
    // "Human beings (homicide)" is named by "human beings", and "Snakes" by "snake".
    const name = label.replace(/\s*\(.*\)\s*$/, "").replace(/s$/i, "").trim();
    if (name.length < 2) continue;
    const at = title.search(new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(e?s)?(?![\\p{L}\\p{N}])`, "iu"));
    if (at >= 0 && (!first || at < first.at || (at === first.at && label.length > first.label.length))) first = { label, at };
  }
  return first?.label ?? null;
}
