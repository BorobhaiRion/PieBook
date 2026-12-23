import { drawForPage } from "@/lib/draw";
import { getDrawable } from "@/lib/drawable";
import { parseFrame } from "@/lib/figure-image";
import { getTopNews } from "@/lib/headlines";

/** /figure/12/card-0.svg: a figure drawn for one place on the site (lib/figure-image.ts). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  const size = parseFrame(file);
  const story = size && (id === "news" ? { title: "", figure: (await getTopNews())?.figure } : await getDrawable(id));
  const figure = story?.figure;
  if (!size || !figure) return new Response("Figure not found", { status: 404 });

  return new Response(await drawForPage(figure, size.width, size.height, story.title), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      // A picture never needs to run or load anything, even when opened by itself.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
      // The address changes with the figure, so one drawing serves everyone for a day.
      "cache-control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
