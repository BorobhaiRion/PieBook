/**
 * What makes a figure readable at a glance: values printed where they belong instead of on an axis, the row
 * the headline names in full colour, and a line's newest value marked. Done while drawing, so the stored
 * figure stays as it was and older stories get the same look.
 */
import { isPair } from "./chart-theme.ts";
import { figureMeasure, writtenLabel } from "./figure-text.ts";
import { textWidth } from "./text-width.ts";
import type { Figure } from "./types";

export const STRONG = "#257de0";
/** The other rows, when one is picked out. Each still has its name and value printed in dark type. */
export const SOFT = "#9dc3ee";
const INK = "#191919", MUTED = "#666666", BASE = "#b8b8b8";
const SIZE = 13;
const MOST_BARS = 15, MOST_COLUMNS = 12;

type Channel = Record<string, unknown> & { field?: string; type?: string; axis?: Record<string, unknown> | null; scale?: Record<string, unknown> };
type Mark = Record<string, unknown> & { type?: string };
type Spec = { mark?: Mark; encoding?: Record<string, Channel>; layer?: { mark: Mark; encoding?: Record<string, unknown> }[] };
type Row = { x: string; y: number };

/** The row the headline is about: the one it names first. Null when it names none, or when there is nothing to pick from. */
export function namedRow(title: string, labels: string[]): string | null {
  const names = [...new Set(labels)];
  if (!title || names.length < 3) return null;
  let first: { label: string; at: number } | null = null;
  for (const label of names) {
    // "Human beings (homicide)" is named by "human beings", and "Snakes" by "snake".
    const name = label.replace(/\s*\(.*\)\s*$/, "").replace(/s$/i, "").trim();
    if (name.length < 2) continue;
    const at = title.search(new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(e?s)?(?![\\p{L}\\p{N}])`, "iu"));
    if (at >= 0 && (!first || at < first.at || (at === first.at && label.length > first.label.length))) first = { label, at };
  }
  return first?.label ?? null;
}

/** One number of decimals for the whole figure, so the values line up. */
function numberFormat(values: number[]) {
  const decimals = Math.min(3, Math.max(...values.map((v) => (String(v).split(".")[1] ?? "").length)));
  return {
    format: `,.${decimals}f`, decimals,
    width: (v: number) => textWidth(v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }), SIZE),
  };
}

const is = (field: string, value: string) => `datum.${field} === ${JSON.stringify(value)}`;
const valueText = { type: "text", fontSize: SIZE, fontWeight: 600, color: INK };
const pick = (named: string | null) => (named ? { condition: { test: is("x", named), value: STRONG }, value: SOFT } : undefined);
/** The chosen row's name stands out too, so the choice doesn't rest on colour alone. */
const nameAxis = (axis: Channel["axis"], named: string | null) => ({
  ...axis,
  ...(named && {
    labelColor: { condition: { test: is("label", named), value: INK }, value: MUTED },
    labelFontWeight: { condition: { test: is("label", named), value: 600 }, value: 400 },
  }),
});

/** Two amounts as two large numbers, each over a slim bar in proportion. The newer or larger one is in full colour. */
function pair(rows: Row[], figure: Pick<Figure, "data" | "chart_spec">, height: number) {
  // Each as it was reported: 156 beside 121.7, not 156.0.
  const { decimals } = numberFormat(rows.map((r) => r.y));
  const byTime = (figure.chart_spec as Spec).encoding?.x?.field === "x";
  const strong = byTime || rows[1].y > rows[0].y ? 1 : 0;
  const percent = /\(\s*%/.test(figureMeasure(figure as Figure) ?? "");
  // Each amount has a line for its name, one for its number and one for its bar.
  const band = height / 2, size = Math.round(Math.min(54, band * 0.46)), left = { value: 0 };
  const y = { field: "x", type: "nominal", sort: null, axis: null, scale: { paddingInner: 0, paddingOuter: 0 } };
  const names = Object.fromEntries(rows.map((r) => [r.x, writtenLabel(String(r.x))]));
  return {
    encoding: { y },
    layer: [
      {
        mark: { type: "bar", height: 8, yOffset: band * 0.36, tooltip: true },
        encoding: {
          x: { field: "y", type: "quantitative", axis: null, scale: { domain: [0, Math.max(...rows.map((r) => r.y))], nice: false } },
          color: { condition: { test: is("x", rows[strong].x), value: STRONG }, value: SOFT },
        },
      },
      { mark: { type: "text", align: "left", baseline: "middle", fontSize: 14, fontWeight: 500, color: MUTED, dy: -band * 0.36 }, encoding: { x: left, text: { value: { expr: `${JSON.stringify(names)}[datum.x]` } } } },
      { mark: { type: "text", align: "left", baseline: "middle", fontSize: size, fontWeight: 600, color: INK, dy: band * 0.02 }, encoding: { x: left, text: { value: { expr: `format(datum.y, ',.${decimals}~f')${percent ? " + '%'" : ""}` } } } },
    ],
  };
}

export function withLook(input: Record<string, unknown>, figure: Pick<Figure, "data" | "chart_spec">, { width = 600, title = "", height = 200 }: { width?: number; title?: string; height?: number } = {}): Record<string, unknown> {
  const spec = input as Spec;
  const { x, y, color, xOffset, yOffset } = spec.encoding ?? {};
  const rows = figure.data as Row[];
  if (!x || !y || !rows.every((r) => typeof r.y === "number" && r.x !== undefined)) return input;
  const groups = (figure.data as { series?: string }[]).map((r) => r.series ?? "");
  const values = rows.map((r) => r.y), { format, decimals, width: wide } = numberFormat(values);
  const mark = spec.mark?.type, named = color ? null : namedRow(title, rows.map((r) => String(r.x)));
  const text = { field: "y", type: "quantitative", format };
  const names = Math.min(200, Math.max(...rows.map((r) => textWidth(String(r.x), 12)))) + 10;

  if (isPair(figure)) return pair(rows, figure, height);

  if (mark === "bar" && y.type === "nominal" && x.field === "y" && !x.bin && !x.stack && rows.length <= MOST_BARS) {
    const high = Math.max(0, ...values), low = Math.min(0, ...values);
    // Room beside the longest bars, so no value is cut off.
    const right = Math.max(0, ...values.filter((v) => v >= 0).map(wide)) + 8, left = low < 0 ? Math.max(...values.filter((v) => v < 0).map(wide)) + 16 : 0;
    const bars = width - names - left - right;
    if (bars >= 60 && high > low) {
      const perPixel = (high - low) / bars;
      const across = { ...x, axis: null, scale: { ...x.scale, domain: [low - left * perPixel, high + right * perPixel], nice: false, zero: false } };
      const down = { ...y, axis: nameAxis(low < 0 ? { ...y.axis, domain: false } : y.axis, named) };
      return {
        layer: [
          { mark: spec.mark, encoding: { y: down, x: across, ...(yOffset && { yOffset }), ...(color ? { color } : named && { color: pick(named) }) } },
          ...(low < 0 ? [{ mark: { type: "rule", color: BASE }, encoding: { x: { datum: 0, type: "quantitative", axis: null } } }] : []),
          {
            mark: { ...valueText, baseline: "middle", align: { expr: "datum.y < 0 ? 'right' : 'left'" }, dx: { expr: "datum.y < 0 ? -5 : 5" } },
            encoding: { y: down, x: across, ...(yOffset && { yOffset }), text },
          },
        ],
      };
    }
  }

  if (mark === "bar" && x.type === "ordinal" && y.field === "y" && !color && !xOffset && rows.length <= MOST_COLUMNS && Math.max(...values.map(wide)) + 4 <= width / rows.length) {
    const high = Math.max(0, ...values), low = Math.min(0, ...values), room = (high - low) * 0.12;
    const up = { ...y, axis: null, scale: { ...y.scale, domain: [low < 0 ? low - room : 0, high > 0 ? high + room : 0], nice: false } };
    return {
      layer: [
        { mark: spec.mark, encoding: { x, y: up, ...(named && { color: pick(named) }) } },
        {
          mark: { ...valueText, align: "center", baseline: { expr: "datum.y < 0 ? 'top' : 'bottom'" }, dy: { expr: "datum.y < 0 ? 5 : -4" } },
          encoding: { x, y: up, text },
        },
      ],
    };
  }

  if (mark === "line" && !color && rows.length >= 4) {
    const last = rows[rows.length - 1], isLast = is("x", String(last.x));
    // On the side the line didn't come from.
    const above = last.y >= rows[rows.length - 2].y;
    const up = { ...y, scale: { ...y.scale, padding: 20 } };
    const label = { ...valueText, align: "right", dx: 5, dy: above ? -13 : 15 };
    const newest = { x, y: up, text: { condition: { test: isLast, ...text }, value: "" } };
    // The highest point too, when it is far enough from the newest one for both numbers to fit.
    const top = Math.max(...values), at = values.lastIndexOf(top), place = at / (rows.length - 1);
    const peakWidth = 36 + wide(top), room = (1 - place) * (width - 50);
    const peak = rows.length >= 8 && top > last.y && room > peakWidth / 2 + wide(last.y) + 12;
    const words = { ...valueText, fontWeight: 500, color: MUTED, dy: -12, align: place * (width - 50) < peakWidth / 2 ? "left" : "center" };
    return {
      layer: [
        { mark: spec.mark, encoding: { x, y: up } },
        ...(peak ? [
          { mark: { type: "point", filled: true, size: 44, color: STRONG }, encoding: { x, y: up, opacity: { condition: { test: is("x", String(rows[at].x)), value: 1 }, value: 0 } } },
          ...[{ ...words, stroke: "#ffffff", strokeWidth: 4, strokeJoin: "round" }, words].map((mark) => ({ mark, encoding: { x, y: up, text: { condition: { test: is("x", String(rows[at].x)), value: `Peak ${top.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}` }, value: "" } } })),
        ] : []),
        // White behind the number, where it crosses the line or a rule.
        { mark: { ...label, stroke: "#ffffff", strokeWidth: 4, strokeJoin: "round" }, encoding: newest },
        { mark: { type: "point", filled: true, size: 70, color: STRONG }, encoding: { x, y: up, opacity: { condition: { test: isLast, value: 1 }, value: 0 } } },
        { mark: label, encoding: newest },
      ],
    };
  }

  // Several lines: the one the headline names comes forward. Colours and legend stay, so all can still be told apart.
  const chosen = mark === "line" && color?.field === "series" ? namedRow(title, groups) : null;
  if (chosen) {
    const isIt = is("series", chosen);
    const forward = { strokeWidth: { condition: { test: isIt, value: 3.5 }, value: 1.75 }, opacity: { condition: { test: isIt, value: 1 }, value: 0.5 } };
    const { mark: line, ...others } = spec;
    // Long lines have large unseen dots for the pointer. They get a layer of their own, or this opacity would show them.
    if (typeof line?.point === "object") {
      return { ...others, layer: [{ mark: { ...line, point: false }, encoding: forward }, { mark: { type: "point", filled: true, tooltip: true, ...(line.point as object) } }] };
    }
    return { ...spec, encoding: { ...spec.encoding, ...forward } };
  }

  // Before and after: both values, outside the pair.
  if (spec.layer && y.type === "nominal" && x.field === "y" && spec.layer[0].mark.type === "line" && rows.length <= 24) {
    const high = Math.max(...values), low = Math.min(...values), side = Math.max(...values.map(wide)) + 14, room = width - names - 2 * side;
    if (room >= 60 && high > low) {
      const perPixel = (high - low) / room;
      const [line, dots] = spec.layer;
      return {
        ...spec,
        transform: [{ joinaggregate: [{ op: "min", field: "y", as: "lowest" }], groupby: ["x"] }],
        encoding: { ...spec.encoding, y: { ...y, axis: { ...y.axis, domain: false } }, x: { ...x, axis: null, scale: { ...x.scale, domain: [low - side * perPixel, high + side * perPixel], nice: false } } },
        layer: [
          { ...line, mark: { ...line.mark, color: "#d9d9d9" } }, dots,
          { mark: { ...valueText, fontWeight: 500, baseline: "middle", align: { expr: "datum.y === datum.lowest ? 'right' : 'left'" }, dx: { expr: "datum.y === datum.lowest ? -11 : 11" } }, encoding: { text } },
        ],
      };
    }
  }

  // Dots: a thin guide leads from each name to its dot.
  if (spec.layer && y.type === "nominal" && x.field === "y") {
    const guided = { ...y, axis: { ...nameAxis(y.axis, named), grid: true } };
    const domain = x.scale?.type === "log" ? (x.scale.domain as [number, number]) : null;
    if (!domain) return { ...spec, encoding: { ...spec.encoding, y: guided } };
    const [from, to] = domain.map(Math.log10), room = Math.max(80, width - names);
    // Far enough right for the value beside the last dot.
    const end = Math.max(to, ...values.map((v) => from + ((Math.log10(v) - from) * room) / (room - 14 - wide(v))));
    const [dots, words] = spec.layer;
    return {
      ...spec,
      encoding: { ...spec.encoding, y: guided, x: { ...x, scale: { ...x.scale, domain: [domain[0], 10 ** end], nice: false } } },
      layer: [
        { ...dots, encoding: { ...dots.encoding, ...(named && { color: pick(named) }) } },
        { ...words, mark: { ...words.mark, fontSize: SIZE, fontWeight: 600, color: INK } },
      ],
    };
  }
  return input;
}
