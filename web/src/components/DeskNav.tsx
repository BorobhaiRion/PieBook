"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

export type DeskItem = { href: string; label: string; count?: number; /** For counts that need nothing from this person. */ quiet?: boolean };
export type DeskGroup = { label: string; items: DeskItem[] };

/** The menu of the pages behind the sign-in: at the side on computers, two rows on phones. */
export default function DeskNav({ groups }: { groups: DeskGroup[] }) {
  const path = usePathname();
  const tab = useSearchParams().get("tab");
  const here = path === "/account/password" ? "/account/settings" : path.startsWith("/admin/people/") ? "/admin/people" : path === "/moderate" && tab === "sent-back" ? "/moderate?tab=sent-back" : path;
  const group = groups.find((g) => g.items.some((i) => i.href === here)) ?? groups[0];

  const row = useRef<HTMLUListElement>(null);
  // On a phone the current page can be off the edge, so bring it to the middle.
  useEffect(() => {
    const list = row.current, item = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && item) list.scrollTo({ left: item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2 });
  }, [here]);

  return (
    <>
      <nav aria-label="Your workspace" className="hidden flex-col gap-7 text-sm lg:sticky lg:top-17 lg:flex lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto lg:[scrollbar-width:thin]">
        {groups.map((g) => (
          <div key={g.label}>
            <p className="border-t-2 border-ink pt-2 pb-1 font-serif text-base font-bold">{g.label}</p>
            <ul>
              {g.items.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} aria-current={i.href === here ? "page" : undefined}
                    className={`flex min-h-10 items-center justify-between gap-2 border-l-[3px] pr-2 pl-3 transition-colors ${i.href === here ? "border-brand bg-wash font-semibold" : "border-transparent hover:bg-wash"}`}>
                    {i.label}<Count item={i} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <nav aria-label="Your workspace" className="min-w-0 lg:hidden">
        {groups.length > 1 && (
          <ul className="mb-1 flex border border-ink text-sm font-semibold">
            {groups.map((g) => {
              const waiting = g.items.reduce((sum, i) => sum + (i.quiet ? 0 : i.count ?? 0), 0);
              return (
                <li key={g.label} className="flex-1">
                  <Link href={g.items[0].href} aria-current={g === group ? "true" : undefined}
                    className={`flex min-h-11 items-center justify-center gap-2 px-2 ${g === group ? "bg-ink text-white" : "hover:bg-wash"}`}>
                    {g.label}{g !== group && <Count item={{ href: "", label: "", count: waiting }} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <ul ref={row} className="nav-scroll relative flex gap-x-5 overflow-x-auto border-b border-rule text-[0.9375rem] font-medium whitespace-nowrap [scrollbar-width:none]">
          {group.items.map((i) => (
            <li key={i.href}>
              <Link href={i.href} aria-current={i.href === here ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 border-b-[3px] ${i.href === here ? "border-brand" : "border-transparent text-muted hover:border-neutral-300"}`}>
                {i.label}<Count item={i} />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

function Count({ item: { count = 0, quiet } }: { item: DeskItem }) {
  if (!count) return null;
  return (
    <span className={`min-w-6 rounded-sm px-1.5 text-center text-xs leading-5 font-semibold tabular-nums ${quiet ? "text-muted" : "bg-brand text-white"}`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}
