export type Block = { type: "heading" | "paragraph" | "list"; lines: string[] };

/**
 * A column is plain text: a blank line starts a paragraph, "## " a subheading and "- " a list.
 * Links and HTML are shown as typed, so a column can't hide where a link goes.
 */
export function columnBlocks(body: string): Block[] {
  const blocks: Block[] = [];
  let open: Block | undefined;
  for (const raw of body.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) { open = undefined; continue; }
    const heading = line.match(/^## +(.+)/), item = line.match(/^[-*] +(.+)/);
    if (heading) { blocks.push({ type: "heading", lines: [heading[1]] }); open = undefined; continue; }
    const type = item ? "list" : "paragraph";
    if (!open || open.type !== type) {
      open = { type, lines: [] };
      blocks.push(open);
    }
    open.lines.push(item ? item[1] : line);
  }
  return blocks;
}

/** Minutes to read, at 230 words a minute. */
export const readingTime = (body: string) => Math.max(1, Math.round(body.trim().split(/\s+/).length / 230));
