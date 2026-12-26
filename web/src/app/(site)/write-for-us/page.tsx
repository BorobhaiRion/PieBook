import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/StoryList";

export const metadata: Metadata = {
  title: "Write for PieBook",
  description: "Become a news reporter or a column writer. Create a free account, apply, and start once an admin approves you.",
  alternates: { canonical: "/write-for-us" },
};

const PARTS: [string, string[]][] = [
  ["News reporter", [
    "You turn numbers from a good source into one clear figure, with a headline and a short summary. An AI checks each figure against its source. Then a moderator or an admin decides.",
  ]],
  ["Column writer", [
    "You write one longer piece a week in your own words. It can be built around a figure, or be plain text, like a story. Columns are not sent to the AI. A moderator or an admin reads each one.",
    "About 400 words is a good length. Subjects from Bangladesh are especially welcome.",
    "You don't need to be a journalist. Students, researchers, teachers and people who know their field well write good columns.",
  ]],
  ["What makes a good column", [
    "Start with what surprised you. If you use a figure, say where its numbers come from and link to the page where you found them. Then tell readers what they would not guess by themselves: what is behind it, who it affects, or what it was ten years ago.",
    "Write it yourself, in your own words. Copied text is refused.",
  ]],
  ["How it is checked", [
    "A moderator or an admin reads everything and compares figures with their source. If something is unclear, you get it back with notes and can send it in again. Nothing appears without approval.",
  ]],
  ["What you get", [
    "Your name on your work, and a page of your own that readers can follow. Everything you publish has a picture to share. The views in a column stay yours.",
    "PieBook doesn't pay writers. It earns nothing at the moment.",
  ]],
];

export default function WriteForUsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Write for PieBook" />
      {PARTS.map(([title, paragraphs]) => (
        <section key={title} className="mb-10">
          <h2 className="mb-2 text-2xl font-bold">{title}</h2>
          {paragraphs.map((p) => <p key={p} className="prose-news mb-4">{p}</p>)}
        </section>
      ))}
      <section className="border-t-2 border-ink pt-5">
        <h2 className="mb-2 text-2xl font-bold">How to start</h2>
        <p className="prose-news mb-6">Create a free account. In your account, choose news figures, columns or both, and send your application. An admin reads it, and you can start once you are approved.</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/account#apply" className="btn">Apply to write</Link>
          <Link href="/columns" className="btn-quiet">Read the columns</Link>
        </div>
      </section>
    </div>
  );
}
