import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import GuessNumber from "@/components/GuessNumber";
import { getGuess } from "@/lib/guesses";

async function load(params: Promise<{ id: string }>) {
  const { id } = await params;
  const guess = /^\d{1,15}$/.test(id) ? await getGuess(Number(id)) : null;
  if (!guess) notFound();
  return guess;
}

/** The preview shows the question and never the answer, so friends have to open it. */
export async function generateMetadata({ params }: PageProps<"/guess/[id]">): Promise<Metadata> {
  const guess = await load(params);
  const description = "Move the slider, then see the real number and what other readers thought.";
  const image = { url: `/card/g${guess.id}/wide.png`, width: 1200, height: 630, alt: `Guess the number: ${guess.question}` };
  return {
    title: guess.question, description, alternates: { canonical: `/guess/${guess.id}` },
    openGraph: { type: "website", title: guess.question, description, images: image },
    twitter: { card: "summary_large_image", title: guess.question, description, images: image },
  };
}

export default function SharedGuessPage({ params }: PageProps<"/guess/[id]">) {
  return <Suspense fallback={<div role="status" aria-label="Loading the question" className="skeleton h-96" />}><Shared params={params} /></Suspense>;
}

async function Shared({ params }: { params: Promise<{ id: string }> }) {
  const guess = await load(params);
  return (
    <>
      <GuessNumber key={guess.id} guess={guess} heading="h1" />
      <p className="mx-auto mt-8 max-w-3xl"><Link href="/guess" className="link">Newest question</Link> or <Link href="/" className="link">today&apos;s news in figures</Link></p>
    </>
  );
}
