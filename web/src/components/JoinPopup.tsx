"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const SEEN = "piebook-join-seen";

const WAYS = [
  { name: "News reporter", what: "Turn numbers from a good source into a news figure.", icon: <path d="M4 20h16M7 16v-5M12 16V5M17 16V9" /> },
  { name: "Column writer", what: "Say what you think, with a figure or in plain text.", icon: <path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.5 19 4 20zM14.5 6l3.5 3.5" /> },
];
const STEPS = ["Create a free account.", "In your account, choose reporter or column writer and apply.", "An admin approves you, and you can start."];

const Icon = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" aria-hidden className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);

/**
 * The invitation to write, behind a pen at the top of every page. It opens by itself once on each device, on a guest's first
 * visit to the front page. The browser closes it on Escape or a click anywhere else, and it never takes over the page.
 */
export default function JoinPopup({ signedIn }: { signedIn?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();

  useEffect(() => {
    if (signedIn || path !== "/") return;
    try { if (localStorage.getItem(SEEN)) return; } catch { return; } // a device that can't remember would see it every time
    const timer = setTimeout(() => {
      const el = box.current;
      if (!el || el.matches(":popover-open") || document.querySelector("dialog[open]")) return;
      try { localStorage.setItem(SEEN, "1"); } catch { return; }
      el.showPopover?.();
    }, 1200);
    return () => clearTimeout(timer);
  }, [path, signedIn]);

  const close = () => box.current?.hidePopover();
  return (
    <>
      <button type="button" popoverTarget="join" aria-label="Write for PieBook" title="Write for PieBook"
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-sm text-brand transition-colors hover:bg-wash">
        <Icon>{WAYS[1].icon}</Icon>
      </button>
      <div ref={box} id="join" popover="auto" role="dialog" aria-labelledby="join-title" className="join-popup">
        <button type="button" popoverTarget="join" popoverTargetAction="hide" aria-label="Close" className="absolute top-2 right-2 flex size-11 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-wash hover:text-ink">
          <Icon><path d="m6 6 12 12M18 6 6 18" /></Icon>
        </button>
        <h2 id="join-title" className="pr-10 text-2xl leading-tight font-bold">Write for PieBook</h2>
        <ul className="mt-4 flex flex-col gap-3">
          {WAYS.map((w) => (
            <li key={w.name} className="flex gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-brand"><Icon>{w.icon}</Icon></span>
              <p className="text-sm leading-snug"><span className="block font-semibold">{w.name}</span><span className="text-neutral-700">{w.what}</span></p>
            </li>
          ))}
        </ul>
        <ol className="mt-4 flex flex-col gap-2 border-t border-rule pt-4 text-sm leading-snug">
          {STEPS.slice(signedIn ? 1 : 0).map((s, i) => (
            <li key={s} className="flex gap-3"><span aria-hidden className="w-4 shrink-0 font-serif font-bold text-brand">{i + 1}</span>{s}</li>
          ))}
        </ol>
        <div className="mt-5 flex items-center gap-4">
          <Link href={signedIn ? "/account#apply" : "/login?new=1&next=%2Faccount%23apply"} onClick={close} className="btn flex-1">{signedIn ? "Apply" : "Sign up"}</Link>
          <Link href="/write-for-us" onClick={close} className="link flex min-h-10 items-center text-sm">Learn more</Link>
        </div>
      </div>
      {/* Catches the click that closes it, so it doesn't open a story as well. */}
      <div aria-hidden className="join-shield" />
    </>
  );
}
