import Link from "next/link";
import { StoryCard } from "./StoryCard";
import { loadVotes } from "@/lib/votes";
import type { Story } from "@/lib/types";

export const PAGE_SIZE = 18;

export function pageNumber(value: string | string[] | undefined): number {
  const n = Number.parseInt(typeof value === "string" ? value : "1", 10);
  return n > 0 ? Math.min(n, 500) : 1;
}

/** One page of stories. Ask for one more than fits so we know whether there are more. */
export default async function StoryList({ stories, page, href, empty, size = PAGE_SIZE }: {
  stories: Story[];
  page: number;
  href: (page: number) => string;
  empty: string;
  size?: number;
}) {
  const shown = stories.slice(0, size);
  const votes = await loadVotes(shown);
  return (
    <>
      {shown.length ? (
        <div className="grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
        </div>
      ) : (
        <p className="border-t border-rule pt-4 text-muted">{page > 1 ? "There are no more stories." : empty}</p>
      )}
      {(page > 1 || stories.length > size) && (
        <nav aria-label="Pages" className="mt-10 flex items-center justify-between border-t border-rule pt-5">
          {page > 1 ? <Link href={href(page - 1)} className="btn-quiet">Newer stories</Link> : <span />}
          {stories.length > size && <Link href={href(page + 1)} className="btn-quiet">Older stories</Link>}
        </nav>
      )}
    </>
  );
}

/** Grey blocks in the shape of the cards that are coming. */
export const ListLoading = () => (
  <div role="status" aria-label="Loading stories" className="grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <div key={i} className="flex flex-col gap-3 border border-rule p-4 sm:p-5">
        <div className="skeleton h-4 w-20" /><div className="skeleton h-12" /><div className="skeleton h-48" /><div className="skeleton h-14" />
      </div>
    ))}
  </div>
);

export const PageTitle = ({ title, intro }: { title: string; intro?: string }) => (
  <header className="mb-8">
    <h1 className="text-4xl font-bold sm:text-5xl">{title}</h1>
    {intro && <p className="mt-3 max-w-[65ch] text-muted">{intro}</p>}
  </header>
);
