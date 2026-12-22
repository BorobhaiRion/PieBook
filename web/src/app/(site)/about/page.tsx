import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/StoryList";

export const metadata: Metadata = {
  title: "How we check figures",
  description: "Where PieBook's numbers come from, how each figure is checked, and what our forecasts mean.",
};

const SECTIONS: [string, string[]][] = [
  ["Who reports", [
    "Stories come from verified human reporters and from PieBook AI, an automated reporter. The byline always says which. An admin reviews every person who applies to report.",
  ]],
  ["What must be true before a story appears", [
    "Every story links to its source. We look for each reported number in that source, and we do the same for numbers in the headline and summary.",
    "A story is published automatically only when its source is on our trusted list, every number is found, a second check agrees that the figure matches the article, and no recent story looks the same. If any of these fails, an editor decides.",
    "Official statistics, such as World Bank data, are read directly from the publisher.",
  ]],
  ["What a forecast means", [
    "Our forecasts extend a past trend in a straight line. The shaded band shows where values would fall 95 times out of 100 if that trend continued. They cannot foresee sudden events, so treat them as estimates and not as facts.",
  ]],
  ["How headlines are chosen", [
    "“What top outlets are covering” counts the newest headlines from major international outlets. Software sorts them into topics by keyword, so a few land in the wrong place. The links go straight to the outlets.",
    "Votes from readers rank the “Most upvoted” list and help choose the lead story. They never change what a figure says.",
  ]],
];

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
      <p className="border-t border-rule pt-5">
        <Link href="/account" className="link">Apply to become a reporter</Link>
      </p>
    </div>
  );
}
