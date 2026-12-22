import { publicJson } from "@/lib/public-json";
import { getStory } from "@/lib/stories";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const story = Number.isInteger(id) && id > 0 ? await getStory(id) : null;
  return story ? publicJson(story) : publicJson({ error: "Story not found" }, 404);
}
