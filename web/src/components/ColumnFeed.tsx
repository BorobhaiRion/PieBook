import Link from "next/link";
import Avatar from "./Avatar";
import FigureBlock from "./FigureBlock";
import ShareButton from "./ShareButton";
import StoryLink from "./StoryLink";
import { followWriter } from "@/app/(site)/by/actions";
import { asStory, introOf } from "@/lib/columns";
import { newsTime } from "@/lib/dates";
import { pictureVersion } from "@/lib/figure-image";
import type { Column } from "@/lib/types";

type Writer = Column["writer"];
/** Who the reader is to these writers. `me` is their own address, when they write too. */
export type Reader = { me: string | null; following: Set<string> };

export function FollowButton({ writer, reader }: { writer: Writer; reader: Reader }) {
  if (writer.handle === reader.me) return null;
  const on = reader.following.has(writer.handle);
  return (
    <form action={followWriter} className="relative z-10 shrink-0">
      <input type="hidden" name="handle" value={writer.handle} />
      <button name="on" value={on ? "0" : "1"} aria-label={on ? `Stop following ${writer.name}` : `Follow ${writer.name}`}
        className={`min-h-9 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors ${on ? "border-neutral-300 bg-white text-muted hover:border-ink" : "border-columns bg-columns text-white hover:bg-teal-900"}`}>
        {on ? "Following" : "Follow"}
      </button>
    </form>
  );
}

/** One column as a post: the person first, then what they say, then their figure. */
export function ColumnPost({ column: c, reader, first }: { column: Column; reader: Reader; first?: boolean }) {
  return (
    <article className="group relative rounded-2xl border border-neutral-200 bg-white transition-colors hover:border-columns">
      <header className="flex items-center gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
        <Avatar name={c.writer.name} handle={c.writer.handle} />
        <div className="min-w-0 flex-1 text-sm leading-snug">
          <p className="truncate"><Link prefetch={false} href={`/by/${c.writer.handle}`} className="relative z-10 text-base font-bold hover:underline">{c.writer.name}</Link></p>
          <p className="truncate text-muted"><time dateTime={c.published_at}>{newsTime(c.published_at)}</time>, @{c.writer.handle}</p>
        </div>
        <FollowButton writer={c.writer} reader={reader} />
      </header>
      <div className="px-4 pt-4 sm:px-5">
        <h2 className="font-sans text-xl leading-snug font-bold sm:text-[1.375rem]">
          <StoryLink href={`/columns/${c.id}`} id={`c${c.id}`} title={c.title} className="card-link decoration-1 underline-offset-4" />
        </h2>
        <p className={c.figure ? "mt-2 leading-relaxed text-neutral-800" : "mt-3 font-serif text-lg leading-relaxed text-neutral-800 sm:text-xl sm:leading-relaxed"}>{introOf(c)} <span aria-hidden className="font-semibold text-columns">Read more</span></p>
      </div>
      {c.figure && <div className="mx-4 mt-4 rounded-xl border border-neutral-200 p-3 sm:mx-5 sm:p-4"><FigureBlock story={asStory(c)} id={`c${c.id}`} frame="wide" first={first} /></div>}
      <footer className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
        <span className="text-muted">Checked by a moderator</span>
        <span className="relative z-10"><ShareButton id={`c${c.id}`} version={pictureVersion(c)} path={`/columns/${c.id}`} title={c.title} what={c.figure ? "figure" : "column"} /></span>
      </footer>
    </article>
  );
}

/** The writers in this part of the feed, as a row of faces to tap. For phones; wide screens list them at the side. */
export const WriterRow = ({ writers }: { writers: Writer[] }) => (
  <ul aria-label="Writers" className="-mx-5 mb-6 flex gap-4 overflow-x-auto px-5 py-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:hidden">
    {writers.map((w) => (
      <li key={w.handle}>
        <Link prefetch={false} href={`/by/${w.handle}`} className="flex w-18 flex-col items-center gap-1.5 text-xs font-medium">
          <span className="rounded-full border-2 border-columns p-[3px]"><Avatar name={w.name} handle={w.handle} className="size-14 text-lg" /></span>
          <span className="w-full truncate text-center">{w.name.split(/\s+/)[0]}</span>
        </Link>
      </li>
    ))}
  </ul>
);
