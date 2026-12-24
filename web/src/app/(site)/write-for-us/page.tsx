import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/StoryList";

export const metadata: Metadata = {
  title: "Write for PieBook",
  description: "Write a short column around one number that surprised you. You choose the subject, we check the figure.",
  alternates: { canonical: "/write-for-us" },
};

const PARTS: [string, string[]][] = [
  ["What we look for", [
    "One number that surprised you, one figure that shows it, and about 400 words on why it matters. Subjects from Bangladesh are especially welcome.",
    "You don't need to be a journalist. Students, researchers, teachers and people who know their field well write good columns.",
  ]],
  ["What makes a good column", [
    "Start with the number. Say where it comes from, and link to the page where you found it. Then tell readers what they would not guess by themselves: what is behind it, who it affects, or what it was ten years ago.",
    "Write it yourself, in your own words. Copied text is refused.",
  ]],
  ["How it is checked", [
    "A moderator reads every column and compares the figure with its source. If something is unclear, you get it back with notes and can send it in again. Nothing appears without approval.",
  ]],
  ["What you get", [
    "Your name on the column, and a page of your own that readers can follow. Every column has a picture to share. The views in it stay yours.",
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
        <p className="prose-news mb-6">Create an account, then send an application from your profile. Tell us the number you want to write about, and that you would like to write columns. If it fits, an admin invites you.</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/account#apply" className="btn">Apply to write</Link>
          <Link href="/columns" className="btn-quiet">Read the columns</Link>
        </div>
      </section>
    </div>
  );
}
