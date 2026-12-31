import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import ShareButton from "@/components/ShareButton";
import FigureBlock from "@/components/FigureBlock";
import { Opening } from "@/components/StoryLink";
import AuthorName from "@/components/AuthorName";
import { Kicker, LeadStory, SectionHeading, StoryCard, StoryVotes } from "@/components/StoryCard";
import { getCurrentUser, isStaff } from "@/lib/auth";
import { longDate, newsTime } from "@/lib/dates";
import { pictureVersion } from "@/lib/figure-image";
import { richness } from "@/lib/front";
import { keyNumber, numberContext } from "@/lib/key-number";
import { SITE_URL } from "@/lib/site";
import { INSTAGRAM_URL } from "@/lib/social";
import { getStory, listStories, recentArchive } from "@/lib/stories";
import { topicByName } from "@/lib/topics";
import { partsOf, shortly } from "@/lib/summary";
import type { Story } from "@/lib/types";
import { loadVotes } from "@/lib/votes";
import ReviewForm from "../../(desk)/moderate/ReviewForm";

async function load(params: Promise<{ id: string }>) {
  const id = Number((await params).id);
  const story = Number.isSafeInteger(id) && id > 0 ? await getStory(id) : null;
  if (!story) notFound();
  return story;
}

export async function generateMetadata({ params }: PageProps<"/story/[id]">): Promise<Metadata> {
  const story = await load(params);
  // X, Facebook and messaging apps show the figure when someone posts the link.
  const card = story.figure ? [{ url: `/card/${story.id}/wide.png?v=${pictureVersion(story)}`, width: 1200, height: 630, alt: `Figure: ${story.title}` }] : undefined;
  return {
    title: story.title,
    description: shortly(story.summary),
    alternates: { canonical: `/story/${story.id}` },
    openGraph: { type: "article", title: story.title, description: shortly(story.summary), publishedTime: story.published_at, section: story.topic, images: card },
    twitter: { card: "summary_large_image", images: card },
    robots: story.is_sample ? { index: false } : undefined,
  };
}

const CHECKS = {
  "official-data": "The numbers were read directly from the publisher's official data service, and a moderator approved the figure.",
  ai: "Every number was found in the source, and an automated check compared the figure with the article. A moderator then approved it.",
  editor: "A moderator compared the figure with its source and approved it.",
};

const CREATIVE_CHECK =
  "Our AI reporter researched the question. Each number had to be on the page it names, in a sentence or table about the same thing, or come straight from an open dataset. A moderator then approved the figure.";

export default function StoryPage({ params }: PageProps<"/story/[id]">) {
  return (
    <Suspense fallback={<Opening label="Loading story" />}>
      <StoryBody params={params} />
    </Suspense>
  );
}

async function StoryBody({ params }: { params: Promise<{ id: string }> }) {
  const [story, user] = await Promise.all([load(params), getCurrentUser()]);
  // Two short lists instead of the whole week: this page needs four stories.
  const [same, newest] = await Promise.all([listStories({ topic: story.topic, limit: 5 }), listStories({ limit: 8 })]);
  const live = [...same, ...newest.filter((n) => !same.some((s) => s.id === n.id))].filter((s) => s.id !== story.id);
  // Ended stories fill the places that live ones leave empty.
  const ended = live.length < 4 ? (await recentArchive().catch(() => [])).filter((s) => s.id !== story.id && !live.some((l) => l.id === s.id)) : [];
  const others = [...live, ...ended];
  // The same section first, then the figures with the most to look at.
  const [next, ...related] = [...others.filter((s) => s.topic === story.topic), ...others.filter((s) => s.topic !== story.topic).sort((a, b) => richness(b) - richness(a))].slice(0, 4);
  const number = keyNumber(story), context = numberContext(story);
  const sameTopic = related.every((s) => s.topic === story.topic);
  const { text, credit } = partsOf(story.summary);
  const votes = await loadVotes([story, next ?? null, ...related]);

  return (
    <>
      {!story.is_sample && <StructuredData story={story} />}
      <article className="mx-auto max-w-4xl">
        <Kicker story={story} />
        <h1 className="mt-2 text-3xl leading-[1.1] font-bold sm:text-5xl sm:leading-[1.08]">{story.title}</h1>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5">
          <div className="text-sm">
            <p>
              By <AuthorName story={story} className="font-semibold" />
              {story.by_ai && <span className="text-muted">, an automated reporter</span>}
            </p>
            <p className="text-muted">
              <time dateTime={story.published_at} title={longDate(story.published_at)}>{newsTime(story.published_at)}</time>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <StoryVotes story={story} votes={votes} invite />
            {story.figure && <ShareButton id={String(story.id)} version={pictureVersion(story)} path={`/story/${story.id}`} title={story.title} labelled />}
          </div>
        </div>

        {!story.live && (
          <p className="mt-6 border-l-4 border-neutral-400 bg-wash px-4 py-3 text-sm">
            <span className="font-semibold">From the archive.</span> The numbers were right on {longDate(story.published_at)} and may have changed since. Voting has closed.{" "}
            <Link href={`/topic/${topicByName(story.topic).slug}`} className="link">Newest {topicByName(story.topic).name} stories</Link>
          </p>
        )}

        {/* Two values are already written large in the figure itself. */}
        {number && (story.figure?.data.length ?? 0) > 2 && (
          <p className="mt-7 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="font-serif text-6xl leading-none font-bold tracking-tight tabular-nums sm:text-7xl">{number.text}</span>
            {context && <span className="text-lg text-muted">{context}</span>}
          </p>
        )}
        <div className="mt-7"><FigureBlock story={story} frame="full" /></div>
        <p className="prose-news mt-8 max-w-[65ch]">{text}</p>
        {credit && <p className="mt-4 max-w-[75ch] text-sm leading-relaxed text-muted">{credit}</p>}
        {story.prompt && (
          <p className="mt-6 max-w-[65ch] border-l-4 border-brand bg-wash px-4 py-3">
            <span className="block text-sm font-semibold">Our newsroom asked</span>
            {story.prompt}
          </p>
        )}

        <aside className="mt-10 grid gap-x-10 gap-y-6 border-t-2 border-ink pt-5 sm:grid-cols-2">
          <div>
            <h2 className="text-lg font-bold">Where the numbers come from</h2>
            <p className="mt-2 text-sm leading-relaxed">
              {!story.sources.length && <a href={story.source_url} target="_blank" rel="noopener noreferrer" className="link">Read the original at {story.source_name}</a>}
            </p>
            <ul className="text-sm">
              {story.sources.map((s, i) => (
                <li key={i} className="border-t border-rule py-2">
                  {s.label}: <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="link break-words">{new URL(s.url).hostname.replace(/^www\./, "")}</a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-lg font-bold">How this was checked</h2>
            <p className="mt-2 text-sm leading-relaxed">
              {story.is_sample ? "This is demo content and was not checked." : story.prompt ? CREATIVE_CHECK : story.checked_by ? CHECKS[story.checked_by] : "It was checked before publication."}{" "}
              <Link href="/about" className="link">Our standards</Link>
            </p>
          </div>
        </aside>

        {isStaff(user) && !story.is_sample && (
          <section className="mt-10 bg-wash p-4">
            <h2 className="mb-3 text-lg font-bold">Take this story down</h2>
            <ReviewForm id={story.id} decisions={["changes", "reject"]} labels={{ changes: "Take down and ask for changes", reject: "Take down for good" }} />
          </section>
        )}
      </article>

      {next && (
        <section className="mx-auto mt-16 max-w-4xl">
          <SectionHeading title="Next figure" />
          <LeadStory story={next} votes={votes} later />
        </section>
      )}

      {related.length > 0 && (
        <section className="mt-16">
          <SectionHeading title={sameTopic ? `More in ${story.topic}` : "Read next"} href={sameTopic ? `/topic/${topicByName(story.topic).slug}` : "/latest"} />
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {related.map((s) => <StoryCard key={s.id} story={s} votes={votes} />)}
          </div>
        </section>
      )}
    </>
  );
}

/** Tells search engines this is a news article. */
function StructuredData({ story }: { story: Story }) {
  const json = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: story.title,
    description: story.summary,
    datePublished: story.published_at,
    articleSection: story.topic,
    mainEntityOfPage: `${SITE_URL}/story/${story.id}`,
    author: { "@type": story.by_ai ? "Organization" : "Person", name: story.author_name, ...(story.author_handle && { url: `${SITE_URL}/by/${story.author_handle}` }) },
    publisher: { "@type": "Organization", name: "PieBook", url: SITE_URL, sameAs: [INSTAGRAM_URL] },
    isBasedOn: story.source_url,
  }).replace(/</g, "\\u003c"); // story text must not be able to close the script tag
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
