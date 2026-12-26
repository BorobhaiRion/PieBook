import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import Avatar from "@/components/Avatar";
import { ColumnCard } from "@/components/ColumnCard";
import ColumnText from "@/components/ColumnText";
import FigureBlock from "@/components/FigureBlock";
import ShareButton from "@/components/ShareButton";
import { SectionHeading } from "@/components/StoryCard";
import { Opening } from "@/components/StoryLink";
import { getCurrentUser, isStaff } from "@/lib/auth";
import { readingTime } from "@/lib/column-text";
import { asStory, getColumn, listColumns } from "@/lib/columns";
import { longDate } from "@/lib/dates";
import { pictureVersion } from "@/lib/figure-image";
import { SITE_URL } from "@/lib/site";
import ReviewForm from "../../(desk)/moderate/ReviewForm";

async function load(params: Promise<{ id: string }>) {
  const id = Number((await params).id);
  const column = Number.isSafeInteger(id) && id > 0 ? await getColumn(id) : null;
  if (!column) notFound();
  return column;
}

export async function generateMetadata({ params }: PageProps<"/columns/[id]">): Promise<Metadata> {
  const c = await load(params);
  const card = [{ url: `/card/c${c.id}/wide.png?v=${pictureVersion(c)}`, width: 1200, height: 630, alt: `${c.figure ? "Figure" : "Column"}: ${c.title}` }];
  return {
    title: c.title, description: c.intro, alternates: { canonical: `/columns/${c.id}` },
    openGraph: { type: "article", title: c.title, description: c.intro, publishedTime: c.published_at, authors: [c.writer.name], images: card },
    twitter: { card: "summary_large_image", images: card },
  };
}

export default function ColumnPage({ params }: PageProps<"/columns/[id]">) {
  return (
    <Suspense fallback={<Opening label="Loading column" />}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const [c, user] = await Promise.all([load(params), getCurrentUser()]);
  const story = asStory(c);
  const more = (await listColumns({ limit: 4 })).filter((x) => x.id !== c.id).slice(0, 3);
  const json = JSON.stringify({
    "@context": "https://schema.org", "@type": "OpinionNewsArticle", headline: c.title, description: c.intro, datePublished: c.published_at,
    mainEntityOfPage: `${SITE_URL}/columns/${c.id}`, author: { "@type": "Person", name: c.writer.name, url: `${SITE_URL}/by/${c.writer.handle}` },
    publisher: { "@type": "Organization", name: "PieBook", url: SITE_URL }, isBasedOn: c.source_url ?? undefined,
  }).replace(/</g, "\\u003c"); // the column's text must not be able to close the script tag

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
      <article className="mx-auto max-w-4xl">
        <p className="text-sm font-semibold text-columns"><Link href="/columns" className="hover:underline">Column</Link></p>
        <h1 className="mt-2 text-3xl leading-[1.1] font-bold sm:text-5xl sm:leading-[1.08]">{c.title}</h1>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5">
          <div className="flex items-center gap-3 text-sm">
            <Avatar name={c.writer.name} handle={c.writer.handle} />
            <div>
            <p>By <Link href={`/by/${c.writer.handle}`} className="font-semibold hover:underline">{c.writer.name}</Link></p>
            <p className="text-muted"><time dateTime={c.published_at}>{longDate(c.published_at)}</time>, {readingTime(c.body!)} minute read</p>
            </div>
          </div>
          <ShareButton id={`c${c.id}`} version={pictureVersion(c)} path={`/columns/${c.id}`} title={c.title} what={c.figure ? "figure" : "column"} labelled />
        </div>
        {c.figure && <div className="mt-7"><FigureBlock story={story} id={`c${c.id}`} frame="full" /></div>}
        <div className="mt-8"><ColumnText body={c.body!} /></div>

        <aside className="mt-10 grid gap-x-10 gap-y-6 border-t-2 border-ink pt-5 sm:grid-cols-2">
          <div>
            <h2 className="text-lg font-bold">About {c.writer.name}</h2>
            {c.writer.bio && <p className="mt-2 text-sm leading-relaxed">{c.writer.bio}</p>}
            <p className="mt-2 text-sm"><Link href={`/by/${c.writer.handle}`} className="link">More by this writer</Link></p>
          </div>
          <div>
            <h2 className="text-lg font-bold">{c.figure ? "Where the numbers come from" : "About this column"}</h2>
            <p className="mt-2 text-sm leading-relaxed">
              {c.source_url && <><a href={c.source_url} target="_blank" rel="noopener noreferrer nofollow" className="link">Read the source at {story.source_name}</a>. </>}A moderator read this column before it was published. The views are the writer&apos;s own.
            </p>
          </div>
        </aside>

        {isStaff(user) && (
          <section className="mt-10 bg-wash p-4">
            <h2 className="mb-3 text-lg font-bold">Take this column down</h2>
            <ReviewForm kind="column" id={c.id} decisions={["changes", "reject"]} labels={{ changes: "Take down and ask for changes", reject: "Take down for good" }} />
          </section>
        )}
      </article>

      {more.length > 0 && (
        <section className="mt-16">
          <SectionHeading title="More columns" href="/columns" />
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">{more.map((x) => <ColumnCard key={x.id} column={x} />)}</div>
        </section>
      )}
    </>
  );
}
