"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TOPICS } from "@/lib/topics";

const LINKS = [
  { href: "/latest", label: "Latest" },
  ...TOPICS.map((t) => ({ href: `/topic/${t.slug}`, label: t.short })),
  { href: "/forecasts", label: "Forecasts" },
  { href: "/columns", label: "Columns" },
];

/** Marks the section being read. Split out so the plain links can show before the address is known. */
export default function SectionNav() {
  return <SectionLinks current={usePathname()} />;
}

export function SectionLinks({ current }: { current?: string }) {
  return (
    <ul className="flex gap-x-5 overflow-x-auto text-[0.9375rem] font-medium whitespace-nowrap [scrollbar-width:none] lg:justify-between">
      {LINKS.map((l) => {
        const here = current === l.href;
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={here ? "page" : undefined}
              className={`flex min-h-11 items-center border-b-[3px] ${here ? "border-brand" : "border-transparent hover:border-neutral-300"}`}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
