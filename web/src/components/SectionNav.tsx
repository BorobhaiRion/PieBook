"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { TOPICS } from "@/lib/topics";

const LINKS = [
  { href: "/latest", label: "Latest" },
  ...TOPICS.map((t) => ({ href: `/topic/${t.slug}`, label: t.short })),
  { href: "/forecasts", label: "Forecasts" },
  { href: "/columns", label: "Columns" },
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
    <ul className="nav-scroll relative flex gap-x-5 overflow-x-auto text-[0.9375rem] font-medium whitespace-nowrap [scrollbar-width:none] lg:justify-between">
      {LINKS.map((l) => {
        const here = current === l.href;
        return (
          <li key={l.href}>
            <Link
              // Not preloaded: thirteen requests on every first visit, for pages most readers don't open.
              prefetch={false}
              href={l.href}
              aria-current={here ? "page" : undefined}
              className={`flex min-h-11 items-center border-b-[3px] transition-colors ${here ? "border-brand" : "border-transparent hover:border-neutral-300"}`}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
