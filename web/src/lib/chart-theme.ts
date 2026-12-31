import type { Figure } from "./types";

// Colour-blind-checked order. Never reorder: a series keeps its colour by position.
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const MUTED = "#666666";

/** How many legend names fit side by side, so none run off the edge. */
export function legendColumns(data: Figure["data"], width: number): number {
  const names = new Set(data.map((d) => String(d.series ?? d.x)));
  const longest = Math.max(...[...names].map((n) => n.length));
  // About 5.6 pixels a letter, plus the dot and the gap. The axis takes some of the width.
  return Math.max(1, Math.min(4, Math.floor((width - 50) / (longest * 5.6 + 30))));
}

/** One look for every figure, whoever made it. */
export const chartTheme = (font: string, columns = 4) => ({
  font,
  view: { stroke: null },
  // Gaps of about half a bar.
  scale: { barBandPaddingInner: 0.34, barBandPaddingOuter: 0.17 },
  axis: {
    labelColor: MUTED, titleColor: MUTED, labelFontSize: 12, titleFontSize: 12, titleFontWeight: 500,
    domainColor: "#b8b8b8", tickColor: "#b8b8b8", gridColor: "#e7e7e7", labelPadding: 6, labelSeparation: 10,
  },
  axisQuantitative: { domain: false, ticks: false, tickCount: 5 },
  axisBand: { grid: false, ticks: false },
  axisPoint: { grid: false, ticks: false },
  axisTemporal: { grid: true, tickCount: 6, labelOverlap: true },
  axisX: { labelAngle: 0 },
  axisY: { labelLimit: 200 },
  legend: { orient: "top", title: null, labelColor: "#191919", labelFontSize: 12, symbolSize: 90, columns, labelLimit: 280, offset: 12 },
  range: { category: SERIES },
  mark: { color: SERIES[0] },
  line: { strokeWidth: 2.25, strokeCap: "round", strokeJoin: "round" },
  point: { size: 36, filled: true, opacity: 1 },
  rect: { stroke: "#ffffff", strokeWidth: 2 },
  arc: { stroke: "#ffffff", strokeWidth: 2 },
  text: { color: "#191919", fontSize: 12 },
});

/** Two amounts and nothing else. They are written out large, because two bars alone say little. */
export function isPair({ data, chart_spec }: Pick<Figure, "data" | "chart_spec">): boolean {
  const spec = chart_spec as { mark?: { type?: string }; encoding?: Record<string, { bin?: unknown }> };
  return data.length === 2 && spec.mark?.type === "bar" && !spec.encoding?.color && !spec.encoding?.x?.bin && data.every((d) => typeof d.y === "number" && d.y >= 0 && d.x !== undefined) && data.some((d) => (d.y as number) > 0);
}

/** Figures with a row per name get only the room they need, so two bars don't become two slabs. */
export function fitHeight(figure: Figure, height: number) {
  if (isPair(figure)) return Math.min(height, 210);
  const rows = new Set(figure.data.map((d) => d.series)).size;
  if (figure.chart_spec.name === "rank") return Math.min(height, 40 + 42 * rows);
  const names = new Set(figure.data.map((d) => d.x)).size;
  if (figure.chart_spec.name === "icons") return Math.min(height, 26 + 38 * names);
  if (figure.chart_spec.name === "pyramid") return Math.min(height, 30 + 22 * names);
  if (figure.chart_spec.name === "calendar") return Math.min(height, 230);
  if (figure.chart_spec.name === "swarm" || figure.chart_spec.name === "stripes") return Math.min(height, 270);
  const y = (figure.chart_spec.encoding as { y?: { type?: string; field?: string } } | undefined)?.y;
  if (y?.type !== "nominal" || !y.field) return height;
  return Math.min(height, 70 + 40 * new Set(figure.data.map((d) => d[y.field!])).size);
}
