import { CARD_SIZES, renderCard, renderQuestionCard, type CardFormat } from "@/lib/card";
import { getDrawable } from "@/lib/drawable";
import { getGuess } from "@/lib/guesses";

/** /card/12/wide.png and /card/12/post.png: a story's figure as a picture to share. "c12" is a column, "g12" a question. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  const format = file.replace(/\.png$/, "");
  const known = file.endsWith(".png") && Object.hasOwn(CARD_SIZES, format);
  const asked = known ? id.match(/^g(\d{1,15})$/)?.[1] : undefined;
  const guess = asked ? await getGuess(Number(asked)) : null;
  const story = known && !asked ? await getDrawable(id) : null;
  // A column in plain text gets a card with its words. A story always has a figure.
  if (!story?.figure && !(story && id.startsWith("c")) && !guess) return new Response("Card not found", { status: 404 });

  const card = guess ? renderQuestionCard(guess, format as CardFormat) : renderCard(story!, format as CardFormat);
  const image = await (await card).arrayBuffer();
  return new Response(image, {
    headers: {
      "content-type": "image/png",
      "content-disposition": `inline; filename="piebook-${id}-${format}.png"`,
      "access-control-allow-origin": "*",
      // Drawing is slow, so the hosting network keeps each card for a day. A story taken down leaves it by then.
      "cache-control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
