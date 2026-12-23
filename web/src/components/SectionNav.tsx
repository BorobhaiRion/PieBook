"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { TOPICS } from "@/lib/topics";

const LINKS: { href: string; label: string; special?: { rest: string; here: string } }[] = [
  { href: "/latest", label: "Latest" },
  ...TOPICS.filter((t) => t.slug !== "creative").map((t) => ({ href: `/topic/${t.slug}`, label: t.short })),
  { href: "/forecasts", label: "Forecasts" },
  // Not the news of the day, so they come last, each in a frame of its own colour.
  { href: "/topic/creative", label: "Creative", special: { rest: "border-creative text-creative hover:bg-violet-50", here: "border-creative bg-creative text-white" } },
  { href: "/columns", label: "Columns", special: { rest: "border-columns text-columns hover:bg-teal-50", here: "border-columns bg-columns text-white" } },
];

/** Marks the section being read. Split out so the plain links can show before the address is known. */
export default function SectionNav() {
  const current = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  // On a phone the current section can be off the edge, so bring it to the middle.
  useEffect(() => {
    const list = ref.current?.querySelector("ul"), here = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && here) list.scrollTo({ left: here.offsetLeft - (list.clientWidth - here.offsetWidth) / 2 });
  }, [current]);
  return <div ref={ref}><SectionLinks current={current} /></div>;
}

export function SectionLinks({ current }: { current?: string }) {
  return (
    <ul className="nav-scroll relative flex items-center gap-x-5 overflow-x-auto text-[0.9375rem] font-medium whitespace-nowrap [scrollbar-width:none] lg:justify-between lg:gap-x-3 xl:gap-x-4">
      {LINKS.map((l) => {
        const here = current === l.href;
        return (
          <li key={l.href}>
            <Link
              // Not preloaded: thirteen requests on every first visit, for pages most readers don't open.
              prefetch={false}
              href={l.href}
              aria-current={here ? "page" : undefined}
              className={l.special
                ? `my-1.5 flex min-h-8 items-center rounded-full border-2 px-3 font-semibold transition-colors ${here ? l.special.here : l.special.rest}`
                : `flex min-h-11 items-center border-b-[3px] transition-colors ${here ? "border-brand" : "border-transparent hover:border-neutral-300"}`}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
