"use client";

import { useEffect, useRef } from "react";

/**
 * Uncovers a figure as it scrolls into view: sideways, or upwards for columns. Whatever is on the
 * first screen shows at once, and so does everything for readers who asked for less motion.
 */
export default function Reveal({ up, children }: { up?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < innerHeight) return;
    el.dataset.reveal = "waiting";
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      el.dataset.reveal = "run";
      watcher.disconnect();
    }, { threshold: 0.2 });
    watcher.observe(el);
    return () => {
      watcher.disconnect();
      delete el.dataset.reveal;
    };
  }, []);
  return <div ref={ref} data-up={up || undefined}><div>{children}</div></div>;
}
