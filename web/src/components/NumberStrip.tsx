import Link from "next/link";
import { keyNumber } from "@/lib/key-number";
import type { Story } from "@/lib/types";

const MOST = 4, FEWEST = 3;

/** The day in a few large numbers. Each opens its story. Leaves out the lead, which stands right below. */
export default function NumberStrip({ stories, leadId, title }: { stories: Story[]; leadId?: number; title: string }) {
  const told = stories.filter((s) => s.id !== leadId).flatMap((story) => {
    const number = keyNumber(story);
    return number ? [{ story, number }] : [];
  });
  // One from each section first, so four numbers never tell one story.
  const seen = new Set<string>();
  const first = told.filter(({ story }) => !seen.has(story.topic) && seen.add(story.topic));
  const shown = [...first, ...told.filter((t) => !first.includes(t))].slice(0, MOST);
  if (shown.length < FEWEST) return null;

  return (
    <section aria-labelledby="numbers">
      <h2 id="numbers" className="mb-3 text-xl font-bold">{title}</h2>
      <ul className="number-strip">
        {shown.map(({ story, number }) => (
          <li key={story.id}>
            <Link href={`/story/${story.id}`} className="group flex h-full flex-col gap-1.5">
              <span className="font-serif text-4xl leading-none font-bold tracking-tight whitespace-nowrap tabular-nums xl:text-[2.75rem]">{number.text}</span>
              <span className="line-clamp-3 text-sm leading-snug text-neutral-700 decoration-1 underline-offset-4 group-hover:underline">{number.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
