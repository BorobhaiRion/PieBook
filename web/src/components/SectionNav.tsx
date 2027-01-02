"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { TOPICS } from "@/lib/topics";

const LINKS: { href: string; label: string; special?: { rest: string; here: string } }[] = [
  { href: "/latest", label: "Latest" },
  { href: "/bangladesh", label: "Bangladesh" },
  ...TOPICS.filter((t) => t.slug !== "creative" && t.slug !== "digs").map((t) => ({ href: `/topic/${t.slug}`, label: t.short })),
  { href: "/forecasts", label: "Forecasts" },
  // Not the news of the day, so they come last, each on a line of its own colour. It is pale until the page is open.
  { href: "/topic/creative", label: "Creative", special: { rest: "border-creative/35 hover:border-creative", here: "border-creative" } },
  { href: "/topic/digs", label: "Digs", special: { rest: "border-digs/35 hover:border-digs", here: "border-digs" } },
  { href: "/columns", label: "Columns", special: { rest: "border-columns/35 hover:border-columns", here: "border-columns" } },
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
    <ul className="nav-scroll relative flex items-center gap-x-5 overflow-x-auto text-[0.9375rem] font-medium whitespace-nowrap [scrollbar-width:none] lg:justify-between">
      {LINKS.map((l) => {
        const here = current === l.href;
        return (
          <li key={l.href}>
            <Link
              // Not preloaded: fifteen requests on every first visit, for pages most readers don't open.
              prefetch={false}
              href={l.href}
              aria-current={here ? "page" : undefined}
              className={`flex min-h-11 items-center border-b-[3px] transition-colors ${l.special ? (here ? l.special.here : l.special.rest) : here ? "border-brand" : "border-transparent hover:border-neutral-300"}`}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
