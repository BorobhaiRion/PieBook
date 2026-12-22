import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import FigureBlock from "@/components/FigureBlock";
import { getStory } from "@/lib/stories";

export const metadata: Metadata = { robots: { index: false } };

/** A figure on its own, shown inside the mobile app. */
export default function EmbedPage({ params }: PageProps<"/embed/[id]">) {
  return <Suspense><Embedded params={params} /></Suspense>;
}

async function Embedded({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const story = Number.isSafeInteger(id) && id > 0 ? await getStory(id) : null;
  if (!story?.figure) notFound();
  return <FigureBlock story={story} frame="card" className="max-h-[220px] object-contain object-left" />;
}
