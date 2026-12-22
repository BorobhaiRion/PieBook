import Link from "next/link";
import FigureBlock from "./FigureBlock";
import StoryLink from "./StoryLink";
import { asStory } from "@/lib/columns";
import { longDate } from "@/lib/dates";
import type { Column } from "@/lib/types";

export function ColumnCard({ column: c }: { column: Column }) {
  return (
    <article className="flex min-w-0 flex-col gap-3 border border-neutral-400 bg-white p-4 sm:p-5">
      <div>
        <p className="text-sm font-semibold text-brand"><Link href={`/columns/by/${c.writer.handle}`} className="hover:underline">{c.writer.name}</Link></p>
        <h3 className="mt-1 leading-snug">
          <StoryLink href={`/columns/${c.id}`} id={`c${c.id}`} title={c.title} className="font-serif text-xl font-semibold text-pretty hover:underline hover:decoration-1 hover:underline-offset-4" />
        </h3>
      </div>
      <FigureBlock story={asStory(c)} id={`c${c.id}`} frame="card" />
      <p className="line-clamp-3 text-sm leading-relaxed text-neutral-700">{c.intro}</p>
      <p className="mt-auto text-xs text-muted"><time dateTime={c.published_at}>{longDate(c.published_at)}</time></p>
    </article>
  );
}

export const ColumnGrid = ({ columns }: { columns: Column[] }) => (
  <div className="grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">{columns.map((c) => <ColumnCard key={c.id} column={c} />)}</div>
);
