import type { Metadata } from "next";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireStaff } from "@/lib/auth";
import { pictureVersion } from "@/lib/figure-image";
import { currentGuess } from "@/lib/guesses";
import { aboutBangladesh, bestToPost, englishCaption, firstComment, questionCaption, toldBy } from "@/lib/post";
import { SITE_URL } from "@/lib/site";
import { listStories } from "@/lib/stories";
import { supabaseConfigured } from "@/lib/supabase/config";
import { sharedLink } from "@/lib/visit";
import PostKit, { type Post } from "./PostKit";

export const metadata: Metadata = { title: "Today's post" };

export default function PostPage() {
  if (!supabaseConfigured) return <NotConfigured what="Today's post" />;
  return (
    <>
      <h1 className="mb-2 text-4xl font-bold">Today&apos;s post</h1>
      <p className="mb-8 max-w-prose text-muted">Choose one, save the picture, copy the words and post them yourself. PieBook never posts for you. On Instagram, post the picture, then share the post to your Story and add the link with a link sticker. Then stay a few minutes and answer comments.</p>
      <Suspense fallback={<p role="status" className="text-muted">Choosing…</p>}><Choices /></Suspense>
    </>
  );
}

async function Choices() {
  await requireStaff();
  const [question, stories] = await Promise.all([currentGuess().catch(() => null), listStories({ limit: 50 })]);
  const posts: Post[] = bestToPost(stories.filter((s) => s.id !== question?.story)).map((s) => {
    const link = sharedLink(`${SITE_URL}/story/${s.id}`);
    return { kind: "story", id: s.id, label: aboutBangladesh(s) ? "Figure about Bangladesh" : "Figure", title: s.title, image: `/card/${s.id}/post.png?v=${pictureVersion(s)}`, english: englishCaption(s), comment: firstComment(link, false), link, told: toldBy(s) };
  });
  if (question) {
    const { guess } = question, link = sharedLink(`${SITE_URL}/guess/${guess.id}`);
    posts.unshift({ kind: "guess", id: guess.id, label: "Question for readers", title: guess.question, image: `/card/g${guess.id}/post.png`, english: questionCaption(guess.question), comment: firstComment(link, true), link, told: { title: guess.question } });
  }
  if (!posts.length) return <p className="text-muted">There are no live stories to post yet.</p>;
  return <div className="flex flex-col gap-12">{posts.map((p, i) => <PostKit key={`${p.kind}${p.id}`} post={p} first={!i} />)}</div>;
}
