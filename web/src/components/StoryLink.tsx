"use client";

import Link from "next/link";
import { useEffect, useState, ViewTransition } from "react";

type Opening = { id: string; title: string; image?: string };
// What the reader just chose. The next page shows it at once, while the rest loads.
let opening: Opening | null = null;

/** A link to a story or column that carries its headline and figure over to the next page. */
export default function StoryLink({ href, id, title, className }: { href: string; id: string; title: string; className?: string }) {
  return (
    <Link href={href} className={className} onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // opens elsewhere
      const image = e.currentTarget.closest("article")?.querySelector<HTMLImageElement>("figure img")?.currentSrc;
      opening = { id, title, image };
    }}>{title}</Link>
  );
}

/** Stands in for a page that is still loading: the chosen headline and figure, or grey blocks. */
export function Opening({ label }: { label: string }) {
  const [chosen] = useState(opening);
  useEffect(() => () => { opening = null; }, []);
  return (
    <div className="mx-auto max-w-4xl">
      <p role="status" className="sr-only">{label}</p>
      {chosen ? <p className="text-3xl leading-[1.1] font-bold font-serif text-balance sm:text-5xl sm:leading-[1.08]">{chosen.title}</p> : <div className="skeleton h-24" />}
      <div className="skeleton mt-6 h-10 max-w-sm" />
      {chosen?.image ? (
        <ViewTransition name={`figure-${chosen.id}`} share="morph" default="none">
          <div className="mt-10">
            {/* eslint-disable-next-line @next/next/no-img-element -- the drawing the reader already has */}
            <img src={chosen.image} alt="" className="w-full" />
          </div>
        </ViewTransition>
      ) : <div className="skeleton mt-10 h-80" />}
    </div>
  );
}
