import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ColumnGrid } from "@/components/ColumnCard";
import StoryList, { ListLoading, pageNumber } from "@/components/StoryList";
import { listColumns } from "@/lib/columns";
import { getWriter, WALL_SIZE, writerStories } from "@/lib/writers";
import type { WriterPage } from "@/lib/types";
import { followWriter } from "../actions";

async function load(params: Promise<{ handle: string }>) {
  const writer = await getWriter((await params).handle);
  if (!writer) notFound();
  return writer;
}

export async function generateMetadata({ params }: PageProps<"/by/[handle]">): Promise<Metadata> {
  const w = await load(params);
  return { title: w.name, description: w.bio || `Stories and columns by ${w.name}.`, alternates: { canonical: `/by/${w.handle}` } };
}

export default function ProfilePage(props: PageProps<"/by/[handle]">) {
  return <Suspense fallback={<ListLoading />}><Profile {...props} /></Suspense>;
}

async function Profile({ params, searchParams }: PageProps<"/by/[handle]">) {
  const [w, query] = await Promise.all([load(params), searchParams]);
  const page = pageNumber(query.page);
  // One kind of work at a time, so the page never loads more than a reader asked for.
  const showColumns = w.columns > 0 && (query.show === "columns" || w.stories === 0);
  const link = (p: number) => `/by/${w.handle}?${showColumns ? "show=columns&" : ""}page=${p}`;
  const range = { limit: WALL_SIZE + 1, offset: (page - 1) * WALL_SIZE };

  return (
    <>
      <header className="border-b border-rule pb-8">
        <p className="text-sm font-semibold text-brand">{labels(w)}</p>
        <h1 className="mt-1 text-4xl font-bold break-words sm:text-5xl">{w.name}</h1>
        {w.bio && <p className="prose-news mt-3 max-w-[65ch] break-words">{w.bio}</p>}
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          {w.is_me ? <Link href="/account/public" className="btn-quiet">Edit your page</Link> : (
            <form action={followWriter}>
              <input type="hidden" name="handle" value={w.handle} />
              <button name="on" value={w.following ? "0" : "1"} aria-label={w.following ? `Stop following ${w.name}` : `Follow ${w.name}`} className={w.following ? "btn-quiet" : "btn"}>
                {w.following ? "Following" : "Follow"}
              </button>
            </form>
          )}
          <p className="text-sm text-muted">{count(w.followers, "follower")}</p>
        </div>
        {w.is_ai && <AboutTheAi writer={w} />}
      </header>

      {w.stories > 0 && w.columns > 0 ? (
        <nav aria-label={`Work by ${w.name}`} className="mb-8 flex gap-6 border-b border-rule">
          {[{ href: `/by/${w.handle}`, label: `Stories (${w.stories})`, here: !showColumns }, { href: `/by/${w.handle}?show=columns`, label: `Columns (${w.columns})`, here: showColumns }].map((t) => (
            <Link key={t.label} href={t.href} aria-current={t.here ? "page" : undefined}
              className={`flex min-h-11 items-center border-b-[3px] font-medium ${t.here ? "border-brand" : "border-transparent text-muted hover:border-neutral-300"}`}>{t.label}</Link>
          ))}
        </nav>
      ) : (w.stories > 0 || w.columns > 0) && (
        <h2 className="mt-8 mb-5 text-2xl font-bold">{showColumns ? count(w.columns, "column") : w.stories === 1 ? "1 story" : `${w.stories.toLocaleString("en-GB")} stories`}</h2>
      )}

      {showColumns
        ? <Columns columns={await listColumns({ handle: w.handle, ...range })} page={page} href={link} />
        : <div className={w.stories ? "" : "mt-8"}><StoryList stories={await writerStories(w.handle, range.limit, range.offset)} size={WALL_SIZE} page={page} href={link} empty="Nothing published yet." /></div>}
    </>
  );
}

const count = (n: number, word: string) => `${n.toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;

const labels = (w: WriterPage) =>
  w.is_ai ? "AI reporter" : (w.is_reporter ? (w.is_columnist ? "Reporter and column writer" : "Reporter") : w.is_columnist ? "Column writer" : "Writer");

/** Always shown, whatever name the AI has. An admin can only hide the model and the provider. */
function AboutTheAi({ writer }: { writer: WriterPage }) {
  const models = writer.models.filter((m) => m.model || m.provider);
  return (
    <div className="mt-6 max-w-[65ch] border-l-4 border-brand bg-wash px-4 py-3 text-sm leading-relaxed">
      <p><span className="font-semibold">This is software, not a person.</span> A moderator approves every story before it appears. Official figures are read straight from the publisher. AI writes the news and Creative stories. <Link href="/about" className="link">How we check figures</Link></p>
      {models.length > 0 && (
        <ul className="mt-2">
          {models.map((m, i) => (
            <li key={i} className="break-words">
              {m.model && <>Model: <span className="font-semibold">{m.model.replace(/^@cf\//, "")}</span></>}{m.model && m.provider && ", "}
              {m.provider && <>{m.model ? "run by" : "AI provider:"} <span className="font-semibold">{m.provider}</span></>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Columns({ columns, page, href }: { columns: Awaited<ReturnType<typeof listColumns>>; page: number; href: (page: number) => string }) {
  return (
    <>
      {columns.length ? <ColumnGrid columns={columns.slice(0, WALL_SIZE)} /> : <p className="text-muted">There are no more columns.</p>}
      {(page > 1 || columns.length > WALL_SIZE) && (
        <nav aria-label="Pages" className="mt-10 flex justify-between border-t border-rule pt-5">
          {page > 1 ? <Link href={href(page - 1)} className="btn-quiet">Newer columns</Link> : <span />}
          {columns.length > WALL_SIZE && <Link href={href(page + 1)} className="btn-quiet">Older columns</Link>}
        </nav>
      )}
    </>
  );
}
