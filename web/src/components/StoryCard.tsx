import Link from "next/link";
import AuthorName from "./AuthorName";
import FigureBlock from "./FigureBlock";
import ShareButton from "./ShareButton";
import StoryLink from "./StoryLink";
import VoteButtons from "./VoteButtons";
import { newsTime } from "@/lib/dates";
import { pictureVersion } from "@/lib/figure-image";
import { topicByName } from "@/lib/topics";
import { partsOf } from "@/lib/summary";
import type { Story } from "@/lib/types";

/** Whether this reader can vote, and how they already voted. */
export type Votes = { signedIn: boolean; mine: Map<number, number> };

export function Kicker({ story }: { story: Story }) {
  const topic = topicByName(story.topic);
  return (
    <p className="text-sm font-semibold text-brand">
      {story.is_sample ? "Sample, not real news" : <Link href={`/topic/${topic.slug}`} className="relative z-10 hover:underline">{topic.name}</Link>}
    </p>
  );
}

export function StoryVotes({ story, votes, invite }: { story: Story; votes: Votes; invite?: boolean }) {
  return (
    <VoteButtons
      storyId={story.id}
      score={story.score}
      myVote={votes.mine.get(story.id) ?? 0}
      canVote={votes.signedIn && story.live && !story.is_sample}
      invite={invite && story.live && !story.is_sample}
    />
  );
}

/** Votes, plus the button that opens the share card. */
const Actions = ({ story, votes }: { story: Story; votes: Votes }) => (
  <div className="relative z-10 flex items-center gap-1">
    <StoryVotes story={story} votes={votes} />
    {story.figure && <ShareButton id={String(story.id)} version={pictureVersion(story)} path={`/story/${story.id}`} title={story.title} />}
  </div>
);

/** `whole`: the link covers its card, so a tap on the figure opens the story too. */
const Headline = ({ story, className, whole }: { story: Story; className: string; whole?: boolean }) => (
  <StoryLink href={`/story/${story.id}`} id={String(story.id)} title={story.title}
    className={`font-serif font-semibold text-pretty decoration-1 underline-offset-4 ${whole ? "card-link" : "hover:underline"} ${className}`} />
);

const Meta = ({ story }: { story: Story }) => (
  <p className="text-xs text-muted"><time dateTime={story.published_at}>{newsTime(story.published_at)}</time></p>
);

/** Who wrote it and when, for cards. */
const Byline = ({ story }: { story: Story }) => (
  <p className="min-w-0 text-xs text-muted">
    <AuthorName story={story} className="relative z-10 block truncate font-semibold text-ink" />
    <time dateTime={story.published_at}>{newsTime(story.published_at)}</time>
  </p>
);

/** The main story: headline and summary over a large figure. On a phone the figure comes first, and the words are kept short. `later`: it stands further down, so its figure can wait. */
export function LeadStory({ story, votes, later }: { story: Story; votes: Votes; later?: boolean }) {
  return (
    <article className="group relative flex flex-col">
      <Kicker story={story} />
      <h2 className="mt-1.5 leading-[1.1]"><Headline whole story={story} className="text-3xl sm:text-4xl xl:text-[2.75rem] xl:leading-[1.08]" /></h2>
      <p className="order-1 mt-4 line-clamp-4 max-w-[65ch] text-base leading-relaxed text-neutral-700 sm:order-none sm:mt-3 sm:line-clamp-5 sm:text-lg">{partsOf(story.summary).text}</p>
      <div className="mt-5 sm:mt-6"><FigureBlock story={story} frame="lead" first={!later} /></div>
      <div className="order-2 mt-4 flex items-center justify-between gap-4 sm:order-none"><Byline story={story} /><Actions story={story} votes={votes} /></div>
    </article>
  );
}

/** A story with its figure, for grids and lists. `plain`: without its section, which already stands above it. */
export function StoryCard({ story, votes, plain }: { story: Story; votes: Votes; plain?: boolean }) {
  return (
    <article className="card">
      <div>
        {!plain && <Kicker story={story} />}
        <h3 className="mt-1 leading-snug"><Headline whole story={story} className="text-xl" /></h3>
      </div>
      <div className="min-w-0"><FigureBlock story={story} frame="card" /></div>
      {/* Phones show fewer words in the sections, where the figure and headline already tell it. */}
      <p className={`line-clamp-3 self-start text-sm ${plain ? "max-sm:hidden" : ""} leading-relaxed text-neutral-700`}>{partsOf(story.summary).text}</p>
      <div className="flex self-end items-center justify-between gap-4"><Byline story={story} /><Actions story={story} votes={votes} /></div>
    </article>
  );
}

/** The logo's orange, strongest for first place. */
const RANK_COLOURS = ["text-brand", "text-brand/85", "text-brand/70", "text-brand/60", "text-brand/50"];

/** Headline only, for side columns. */
export function StoryLine({ story, rank }: { story: Story; rank?: number }) {
  return (
    <article className="flex gap-4 border-t border-rule py-3.5">
      {rank && <span aria-hidden className={`w-6 shrink-0 font-serif text-3xl leading-none font-bold ${RANK_COLOURS[rank - 1] ?? RANK_COLOURS[4]}`}>{rank}</span>}
      <div className="flex flex-col gap-1.5">
        <h3 className="leading-snug"><Headline story={story} className="text-[1.0625rem]" /></h3>
        {rank ? <p className="text-xs text-muted">Score {story.score}</p> : <Meta story={story} />}
      </div>
    </article>
  );
}

export function SectionHeading({ title, href, small }: { title: string; href?: string; small?: boolean }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4 border-t-2 border-ink pt-3">
      {small ? <h3 className="text-xl font-bold">{title}</h3> : <h2 className="text-2xl font-bold">{title}</h2>}
      {href && <Link href={href} aria-label={`More: ${title}`} className="link shrink-0 text-sm">See all</Link>}
    </div>
  );
}
