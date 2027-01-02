import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/StoryList";

export const metadata: Metadata = {
  title: "How we check figures",
  description: "Where PieBook's numbers come from, how each figure is checked, and what our forecasts mean.",
};

const SECTIONS: [string, string[]][] = [
  ["Who reports", [
    "Stories come from verified human reporters and from an AI reporter. Choose the name on a story to see who wrote it and everything else they have published. The AI's page always says that it is software. An admin reviews every person who applies to report.",
  ]],
  ["What must be true before a story appears", [
    "Every story links to its source. Software looks for each reported number in that source, and does the same for numbers in the headline and summary. Figures by human reporters are also read by an AI, which tells the moderator what looks wrong. It never decides.",
    "Then a moderator reads it. Nothing appears on PieBook until a person has approved it, including stories by the AI. If something is wrong, the moderator sends it back with feedback, and the reporter fixes it and submits it again.",
    "Official statistics from Eurostat, the European Central Bank, the US Geological Survey, Our World in Data, the World Bank, UNHCR, the US Treasury and other open data services are read directly from the publisher.",
  ]],
  ["What Creative stories are", [
    "Our moderators sometimes ask the AI a question, such as which animals kill the most people. It looks in Wikipedia, open data and the web, and the story shows the question and the page behind every number. Each number must come with the sentence it was read in, and we check that the sentence really is on that page.",
  ]],
  ["What Digs are", [
    "Once a week, software looks through open data for odd, funny and surprising numbers, such as how many cats London's firefighters helped or when New York is loudest. It reads them directly from the publisher, without AI. A moderator approves each one, like every other story.",
  ]],
  ["Where the weather comes from", [
    "The forecasts come from MET Norway, the Norwegian Meteorological Institute. Software reads them about once an hour and works out each day's highest and lowest temperature, so no moderator checks them. Everyone sees the same twenty cities. We never look up where you are. If you have an account, you can choose a city to see on the front page. Other readers can't see that choice, and you can remove it at any time.",
  ]],
  ["How long stories stay", [
    "A story stays in the news for a week after it is approved. The three with the most upvotes can stay for up to 9 days, as long as they keep their place. After that it moves to the archive, where you can still read it but no longer vote on it. Its numbers are not updated there.",
  ]],
  ["What columns are", [
    "Columns are longer pieces by writers we have invited. Some are built around a figure with a named source, and others are plain text. They are not checked by an AI. A moderator or an admin reads each one before it appears. The views in a column are its writer's own.",
  ]],
  ["What we know about visitors", [
    "We count how often each page is opened, and roughly where visits come from, such as a search engine or a social network. We also count how many devices visit in a month. Your browser remembers that it was counted, and tells us once when you first come and once more if you return on another day. We keep only totals. Counting uses no cookies, and we store nothing that could identify you.",
  ]],
  ["How “Guess the number” works", [
    "A moderator chooses a number from a published figure and asks what readers think it is. We add up how many readers chose each place on the slider, and never keep who chose what. The totals appear after 20 guesses. The middle guess is the one with as many guesses below it as above. Anyone can take part, as often as they like, so it shows what our readers thought and is not a scientific poll. War, deaths, disease and disasters are never used.",
  ]],
  ["What a forecast means", [
    "Our forecasts extend a past trend in a straight line. The shaded band shows where values would fall 95 times out of 100 if that trend continued. They cannot foresee sudden events, so treat them as estimates and not as facts.",
  ]],
  ["How headlines are chosen", [
    "“What top outlets are covering” counts the newest headlines from major international outlets. Software sorts them into topics by keyword, so a few land in the wrong place. The links go straight to the outlets.",
    "Votes from readers rank the “Most upvoted” list, help choose the lead story and keep the top three up for longer. They never change what a figure says.",
  ]],
];

/** Who is behind the site and how to reach them. Google News asks for both. Hidden until they are set. */
const PUBLISHER = process.env.PUBLISHER_NAME?.trim(), CONTACT = process.env.CONTACT_EMAIL?.trim();

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="How we check figures" />
      {SECTIONS.map(([title, paragraphs]) => (
        <section key={title} className="mb-10">
          <h2 className="mb-2 text-2xl font-bold">{title}</h2>
          {paragraphs.map((p) => <p key={p} className="prose-news mb-4">{p}</p>)}
        </section>
      ))}
      {(PUBLISHER || CONTACT) && (
        <section id="contact" className="mb-10">
          <h2 className="mb-2 text-2xl font-bold">Who runs PieBook</h2>
          <p className="prose-news">
            {PUBLISHER && <>PieBook is published by {PUBLISHER}. </>}
            {CONTACT && <>To report a mistake or ask a question, write to <a href={`mailto:${CONTACT}`} className="link">{CONTACT}</a>.</>}
          </p>
        </section>
      )}
      <p className="border-t border-rule pt-5"><Link href="/write-for-us" className="link">Write for PieBook</Link></p>
    </div>
  );
}
