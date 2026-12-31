"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { chartTheme, fitHeight, legendColumns } from "@/lib/chart-theme";
import { withLook } from "@/lib/figure-look";
import { readableSpec } from "@/lib/figure-text";
import type { Figure } from "@/lib/types";
import { loadWorld, needsWorld } from "@/lib/world";

type Props = {
  figure: Figure;
  height?: number;
  /** Use the height as given, even when the figure needs less. */
  exact?: boolean;
  label: string;
  onDrawn?: () => void;
};

/** Draws a figure in the browser, with values on hover. Loads the chart library, so most places use ChartImage. */
export default function Chart({ figure, height: maxHeight = 240, exact, label, onDrawn }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const height = exact ? maxHeight : fitHeight(figure, maxHeight);
  const [error, setError] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const done = useEffectEvent(() => { setDrawn(true); onDrawn?.(); });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let view: { finalize: () => void } | undefined;
    let cancelled = false;

    async function draw() {
      try {
        const [{ default: embed }, world] = await Promise.all([import("vega-embed"), needsWorld(figure) ? loadWorld() : undefined]);
        if (cancelled || !el) return;
        const result = await embed(
          el,
          {
            $schema: "https://vega.github.io/schema/vega-lite/v6.json",
            width: "container",
            height,
            autosize: { type: "fit", contains: "padding" },
            background: "transparent",
            ...withLook(readableSpec(figure), figure, { width: el.clientWidth, title: label, height, world }),
            data: { values: figure.data },
          } as never,
          // ast: figures are worked out without eval, which the site's security policy forbids.
          { actions: false, ast: true, renderer: "svg", config: chartTheme(getComputedStyle(el).fontFamily, legendColumns(figure.data, el.clientWidth)) as never },
        );
        if (cancelled) return result.view.finalize();
        view = result.view;
        done();
      } catch {
        if (!cancelled) setError(true);
      }
    }

    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watcher.disconnect();
        draw();
      },
      { rootMargin: "400px" },
    );
    watcher.observe(el);

    return () => {
      cancelled = true;
      watcher.disconnect();
      view?.finalize();
    };
  }, [figure, height, label]);

  if (error) return <p className="text-sm text-red-700">This figure couldn&apos;t be drawn. The data is still in the table.</p>;
  return <div ref={ref} role="img" aria-label={`Figure: ${label}`} className={`w-full ${drawn ? "" : "bg-wash"}`} style={{ minHeight: height }} />;
}
