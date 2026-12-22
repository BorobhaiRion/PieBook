import { CARD_SIZES, renderCard, type CardFormat } from "@/lib/card";
import { getStory } from "@/lib/stories";

/** /card/12/wide.png and /card/12/post.png: a story's figure as a picture to share. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  const format = file.replace(/\.png$/, "");
  const known = file.endsWith(".png") && Object.hasOwn(CARD_SIZES, format);
  const story = known && /^\d{1,15}$/.test(id) ? await getStory(Number(id)) : null;
  if (!story?.figure) return new Response("Card not found", { status: 404 });

  const image = await (await renderCard(story, format as CardFormat)).arrayBuffer();
  return new Response(image, {
    headers: {
      "content-type": "image/png",
      "content-disposition": `inline; filename="piebook-${story.id}-${format}.png"`,
      "access-control-allow-origin": "*",
      // Drawing is slow, so the hosting network keeps each card for a day. A story taken down leaves it by then.
      "cache-control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
