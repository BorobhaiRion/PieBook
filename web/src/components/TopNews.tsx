import { connection } from "next/server";
import ChartImage from "./ChartImage";
import Reveal from "./Reveal";
import { pictureVersion } from "@/lib/figure-image";
import { getTopNews } from "@/lib/headlines";

export default async function TopNews() {
  await connection();
  // The front page still works when headlines can't be read.
  const news = await getTopNews().catch(() => null);
  if (!news) return null;

  return (
    <section aria-labelledby="top-news" className="bg-wash px-4 py-6 sm:px-6 lg:py-8">
      <h2 id="top-news" className="text-2xl font-bold">What top outlets are covering</h2>
      <div className="mt-5 grid gap-8 lg:grid-cols-[5fr_7fr] lg:gap-12">
        <figure className="min-w-0">
          <p className="mb-2 text-sm font-semibold">Headlines by topic, last two days</p>
          <Reveal>
            <ChartImage id="news" figure={news.figure} frame="wide" version={pictureVersion(news.headlines[0])} label={`headlines by topic, last two days. ${news.figure.data.map((d) => `${d.x}: ${d.y}`).join(", ")}`} />
          </Reveal>
          <figcaption className="mt-2 text-xs text-muted">
            {news.total} headlines from {news.outlets} outlets, sorted automatically by keyword. Figure: PieBook
          </figcaption>
        </figure>
        <ul className="grid content-start gap-x-8 sm:grid-cols-2">
          {news.headlines.map((h) => (
            <li key={h.id} className="border-t border-neutral-300 py-3">
              <p className="text-xs font-semibold text-muted">{h.outlet}</p>
              <a href={h.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 block text-[0.9375rem] leading-snug font-medium hover:underline">
                {h.title}<span className="sr-only"> (opens {h.outlet})</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
