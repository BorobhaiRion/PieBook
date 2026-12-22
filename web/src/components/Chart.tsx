"use client";

import { useEffect, useRef, useState } from "react";
import { withoutMeasureTitle } from "@/lib/figure-text";
import type { Figure } from "@/lib/types";

// Colour-blind-checked order. Never reorder: a series keeps its colour by position.
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const MUTED = "#666666";

/** One look for every figure, whoever made it. */
const theme = (font: string) => ({
  font,
  view: { stroke: null },
  axis: {
    labelColor: MUTED, titleColor: MUTED, labelFontSize: 12, titleFontSize: 12, titleFontWeight: 500,
    domainColor: "#b8b8b8", tickColor: "#b8b8b8", gridColor: "#e7e7e7", labelPadding: 6, labelSeparation: 10,
  },
  axisQuantitative: { domain: false, ticks: false, tickCount: 5 },
  axisBand: { grid: false, ticks: false },
  axisPoint: { grid: false },
  axisX: { labelAngle: 0 },
  legend: { orient: "top", title: null, labelColor: "#191919", labelFontSize: 12, symbolSize: 90, columns: 4, offset: 12 },
  range: { category: SERIES },
  mark: { color: SERIES[0] },
  line: { strokeWidth: 2.25, strokeCap: "round", strokeJoin: "round" },
  point: { size: 36, filled: true },
  bar: { cornerRadiusEnd: 3 },
  arc: { stroke: "#ffffff", strokeWidth: 2 },
  text: { color: "#191919", fontSize: 12 },
});

/** Horizontal bars get only the room they need, so two bars don't become two slabs. */
function fitHeight(figure: Figure, height: number) {
  const y = (figure.chart_spec.encoding as { y?: { type?: string } } | undefined)?.y;
  return y?.type === "nominal" ? Math.min(height, 50 + 44 * figure.data.length) : height;
}

/** Draws a figure's Vega-Lite spec once it is close to the screen. */
export default function Chart({ figure, height: maxHeight = 240, label }: { figure: Figure; height?: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const height = fitHeight(figure, maxHeight);
  const [error, setError] = useState(false);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let view: { finalize: () => void } | undefined;
    let cancelled = false;

    async function draw() {
      try {
        const { default: embed } = await import("vega-embed");
        if (cancelled || !el) return;
        const result = await embed(
          el,
          {
            $schema: "https://vega.github.io/schema/vega-lite/v6.json",
            width: "container",
            height,
            autosize: { type: "fit", contains: "padding" },
            background: "transparent",
            ...withoutMeasureTitle(figure.chart_spec),
            data: { values: figure.data },
          } as never,
          { actions: false, renderer: "svg", config: theme(getComputedStyle(el).fontFamily) as never },
        );
        if (cancelled) return result.view.finalize();
        view = result.view;
        setDrawn(true);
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
  }, [figure, height]);

  if (error) return <p className="text-sm text-red-700">This figure couldn&apos;t be drawn. The data is still in the table.</p>;
  return <div ref={ref} role="img" aria-label={`Figure: ${label}`} className={`w-full ${drawn ? "" : "bg-wash"}`} style={{ minHeight: height }} />;
}
