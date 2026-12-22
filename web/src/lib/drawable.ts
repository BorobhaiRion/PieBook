import "server-only";
import { asStory, getColumn } from "./columns";
import { getStory } from "./stories";
import type { Story } from "./types";

/** What a picture's address names: "12" is a story, "c12" a column. */
export async function getDrawable(key: string): Promise<Story | null> {
  const [, column, id] = key.match(/^(c?)(\d{1,15})$/) ?? [];
  if (!id) return null;
  if (!column) return getStory(Number(id));
  const found = await getColumn(Number(id));
  return found && asStory(found);
}
