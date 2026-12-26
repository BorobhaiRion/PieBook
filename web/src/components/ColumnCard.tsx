import Link from "next/link";
import FigureBlock from "./FigureBlock";
import StoryLink from "./StoryLink";
import { asStory, introOf } from "@/lib/columns";
import { longDate } from "@/lib/dates";
import type { Column } from "@/lib/types";

export function ColumnCard({ column: c }: { column: Column }) {
  return (
    <article className="card">
      <div>
        <p className="text-sm font-semibold text-brand"><Link prefetch={false} href={`/by/${c.writer.handle}`} className="relative z-10 hover:underline">{c.writer.name}</Link></p>
        <h3 className="mt-1 leading-snug">
          <StoryLink href={`/columns/${c.id}`} id={`c${c.id}`} title={c.title} className="card-link font-serif text-xl font-semibold text-pretty decoration-1 underline-offset-4" />
        </h3>
      </div>
      {c.figure ? (
        <>
          <div className="min-w-0"><FigureBlock story={asStory(c)} id={`c${c.id}`} frame="card" /></div>
          <p className="line-clamp-3 self-start text-sm leading-relaxed text-neutral-700">{c.intro}</p>
        </>
      ) : <p className="row-span-2 line-clamp-[9] self-start border-l-2 border-columns pl-4 font-serif text-lg leading-relaxed text-neutral-800">{introOf(c)}</p>}
      <p className="self-end text-xs text-muted"><time dateTime={c.published_at}>{longDate(c.published_at)}</time></p>
    </article>
  );
}

export const ColumnGrid = ({ columns }: { columns: Column[] }) => (
  <div className="grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">{columns.map((c) => <ColumnCard key={c.id} column={c} />)}</div>
);
