/**
 * Draws the figures the chart library has no single mark for: maps, slopes, ranks, squares, stripes, spotlights,
 * dot crowds and gaps. Positions are worked out here in pixels, so labels can step aside for each other.
 */
import { specialOf, type Special } from "./figure.ts";
import { figureMeasure, writtenLabel } from "./figure-text.ts";
import { MORE } from "./figure-more.ts";
import { namedRow } from "./named-row.ts";
import { textWidth } from "./text-width.ts";
import type { Figure } from "./types";

export type Row = { x: string; y: number; series?: string };
export type Size = { width: number; height: number; title: string; world?: Land[] };
type Layer = Record<string, unknown>;
/** One country: what it is called, where its label goes, and its outline. The smallest ones are only a point. */
export type Land = { names: string[]; at: number[]; shape?: number[][][][] };

export const BLUE = "#257de0", SOFT = "#9dc3ee", ORANGE = "#f47230", INK = "#191919", MUTED = "#666666", GREY = "#c4c4c4";
export const COLOURS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
export const STEPS = ["#d6e6fa", "#9dc3ee", "#5f9fe6", "#2169bd", "#0c3a74"];

/** A field that already holds pixels. */
export const px = (field: string) => ({ field, type: "quantitative", scale: null, axis: null });
export const own = (field: string, type = "nominal") => ({ field, type, scale: null, legend: null });
export const words = (field = "text") => ({ field, type: "nominal" });
export const text = (more: object = {}) => ({ type: "text", fontSize: 12, color: INK, baseline: "middle", align: "left", ...more });
export const layer = (values: object[], mark: object, encoding: object): Layer => ({ data: { values }, mark, encoding });
/** White behind words that may cross a line. */
export const halo = (values: object[], mark: object, encoding: object): Layer[] =>
  [layer(values, { ...mark, stroke: "#ffffff", strokeWidth: 4, strokeJoin: "round" }, encoding), layer(values, mark, encoding)];

function speller(values: number[], unit: string) {
  const decimals = Math.min(2, Math.max(...values.map((v) => (String(v).split(".")[1] ?? "").length)));
  const sign = /\(\s*%/.test(unit) ? "%" : "";
  return (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + sign;
}

/** "2026-10" as "Oct 2026" and "2026-10-05" as "5 Oct". */
export const short = (label: string) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(label)) return `${Number(label.slice(8))} ${writtenLabel(label.slice(0, 7)).slice(0, 3)}`;
  const full = writtenLabel(label);
  return full === label ? label : `${full.slice(0, 3)} ${full.slice(-4)}`;
};

export const fits = (label: string, room: number, size = 12) => {
  if (textWidth(label, size) <= room) return label;
  let cut = label;
  while (cut && textWidth(`${cut}…`, size) > room) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
};

/** Moves labels apart that would touch, as little as possible, and keeps them all inside. */
export function spread(wanted: number[], gap: number, low: number, high: number): number[] {
  const order = wanted.map((at, i) => ({ at, i })).sort((a, b) => a.at - b.at);
  const step = Math.min(gap, (high - low) / Math.max(1, order.length - 1));
  const out: number[] = [];
  order.forEach(({ at }, n) => out.push(Math.max(at, n ? out[n - 1] + step : low)));
  for (let n = out.length - 1, limit = high; n >= 0; n--, limit = out[n + 1] - step) out[n] = Math.min(out[n], limit);
  const back = new Array<number>(wanted.length);
  order.forEach(({ i }, n) => { back[i] = out[n]; });
  return back;
}

/** Which moments get a label, so that they don't touch. Always the first and the last. */
export function ticks(labels: string[], room: number): number[] {
  const wide = Math.max(...labels.map((l) => textWidth(l, 12))) + 16, last = labels.length - 1;
  const every = Math.max(1, Math.ceil(wide / (room / Math.max(1, last))));
  const out = labels.map((_, i) => i).filter((i) => i % every === 0 && (i === last || last - i >= every));
  return last % every === 0 ? out : [...out, last];
}

/** Round limits that put about as many countries in each colour. */
export function limits(values: number[], groups = STEPS.length): number[] {
  const order = [...values].sort((a, b) => a - b);
  const round = (v: number) => Number(v.toPrecision(2));
  const cuts = Array.from({ length: groups - 1 }, (_, i) => round(order[Math.floor((order.length * (i + 1)) / groups)]));
  return [...new Set(cuts)].filter((c) => c > order[0] && c <= order[order.length - 1]);
}

function map(rows: Row[], { width, height, title, world = [] }: Size, say: (v: number) => string) {
  const known = new Map(rows.map((r) => [r.x.toLowerCase(), r]));
  const cuts = limits(rows.map((r) => r.y));
  const plain = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const groupOf = (v: number) => cuts.filter((c) => v >= c).length;
  // With few groups, the ends of the scale are still its lightest and darkest colours.
  const colour = (g: number) => STEPS[Math.round((g * (STEPS.length - 1)) / Math.max(1, cuts.length))];
  const lands = world.map((land) => ({ ...land, row: land.names.map((n) => known.get(n.toLowerCase())).find(Boolean) }));
  const shape = (l: Land) => ({ type: "Feature", geometry: { type: "MultiPolygon", coordinates: l.shape } });
  const told = (l: (typeof lands)[number]) => ({ name: l.row!.x, amount: say(l.row!.y), fill: colour(groupOf(l.row!.y)) });
  const named = namedRow(title, rows.map((r) => r.x)), star = lands.find((l) => l.row && l.row.x === named);
  const tooltip = [{ field: "name", type: "nominal", title: "Country" }, { field: "amount", type: "nominal", title: "Amount" }];
  const at = { longitude: { field: "lon", type: "quantitative" }, latitude: { field: "lat", type: "quantitative" } };
  const spot = (l: Land) => ({ lon: l.at[0], lat: l.at[1] });

  // The key sits in the empty sea at the bottom, in as many rows as it needs.
  const names = cuts.length ? [`Under ${plain(cuts[0])}`, ...cuts.slice(1).map((c, i) => `${plain(cuts[i])} to ${plain(c)}`), `${plain(cuts[cuts.length - 1])} or more`] : [say(rows[0].y)];
  let x = 0, line = 0;
  const key = [...names.map((n, g) => ({ text: n, fill: colour(g) })), { text: "No data", fill: "#e9e9e9" }].map((k) => {
    const wide = 16 + textWidth(k.text, 12) + 14;
    if (x && x + wide > width) { x = 0; line += 1; }
    const box = { ...k, x: x + 6, tx: x + 15, line };
    x += wide;
    return box;
  }).map((k) => ({ ...k, y: height - 9 - (line - k.line) * 17 }));
  const land = height - (line + 1) * 17 - 6;
  // The projection is worked out here, because the library would also make room for the key. Equal Earth is 2.05 times as wide as high;
  // without Antarctica it is wider still.
  const scale = Math.min(width / 5.42, land / 2.44);
  return {
    projection: { type: "equalEarth", scale, translate: [width / 2, land * 0.575] },
    layer: [
      layer(lands.filter((l) => l.shape && !l.row).map(shape), { type: "geoshape", fill: "#e9e9e9", stroke: "#ffffff", strokeWidth: 0.5 }, {}),
      layer(lands.filter((l) => l.shape && l.row).map((l) => ({ ...shape(l), ...told(l) })), { type: "geoshape", stroke: "#ffffff", strokeWidth: 0.5 }, { fill: own("fill"), tooltip }),
      layer(lands.filter((l) => !l.shape && l.row).map((l) => ({ ...spot(l), ...told(l) })), { type: "circle", size: 22, stroke: "#ffffff", strokeWidth: 0.6, opacity: 1 }, { ...at, fill: own("fill"), tooltip }),
      ...(star ? [
        ...(star.shape ? [layer([shape(star)], { type: "geoshape", fill: null, stroke: INK, strokeWidth: 1.4 }, {})] : []),
        ...halo([{ ...spot(star), text: `${star.row!.x} ${say(star.row!.y)}` }], text({ fontWeight: 600, fontSize: 13, align: star.at[0] > 60 ? "right" : "left", dx: star.at[0] > 60 ? -10 : 10, dy: 14 }), { ...at, text: words() }),
      ] : []),
      layer(key, { type: "square", size: 90, opacity: 1 }, { x: px("x"), y: px("y"), fill: own("fill") }),
      layer(key, text({ color: MUTED }), { x: px("tx"), y: px("y"), text: words() }),
    ],
  };
}

function slope(rows: Row[], { width, height, title }: Size, say: (v: number) => string) {
  const [first, last] = [...new Set(rows.map((r) => r.series!))], names = [...new Set(rows.map((r) => r.x))];
  const of = (when: string) => new Map(rows.filter((r) => r.series === when).map((r) => [r.x, r.y]));
  const was = of(first), now = of(last), values = rows.map((r) => r.y);
  const high = Math.max(...values), low = Math.min(...values), top = 30, bottom = height - 10;
  const y = (v: number) => (high === low ? (top + bottom) / 2 : bottom - ((v - low) / (high - low)) * (bottom - top));
  const left = Math.max(...values.map((v) => textWidth(say(v), 12))) + 14, room = Math.min(width * 0.5, Math.max(...names.map((n) => textWidth(`${n} ${say(now.get(n)!)}`, 13))) * 1.05 + 22);
  const right = width - room, named = namedRow(title, names);
  const tone = (n: string) => (named ? (n === named ? BLUE : GREY) : now.get(n)! >= was.get(n)! ? BLUE : ORANGE);
  const gap = Math.min(16, (bottom - top) / Math.max(1, names.length - 1)), size = gap < 13 ? 11 : 12;
  const starts = spread(names.map((n) => y(was.get(n)!)), gap, top, bottom), ends = spread(names.map((n) => y(now.get(n)!)), gap, top, bottom);
  const lines = names.flatMap((n) => [[left, was, first], [right, now, last]].map(([x, v, when]) => ({ name: n, x, y: y((v as Map<string, number>).get(n)!), fill: tone(n), amount: `${say((v as Map<string, number>).get(n)!)} in ${writtenLabel(String(when))}` })));
  const front = [...lines.filter((l) => l.name !== named), ...lines.filter((l) => l.name === named)];
  const tooltip = [{ field: "name", type: "nominal", title: "Name" }, { field: "amount", type: "nominal", title: "Amount" }];
  const weight = (n: string) => n === named;
  return {
    layer: [
      layer([{ x: left, y: top - 8, y2: bottom + 6 }, { x: right, y: top - 8, y2: bottom + 6 }], { type: "rule", color: "#dcdcdc" }, { x: px("x"), y: px("y"), y2: { field: "y2" } }),
      layer([{ x: left, text: short(first) }, { x: right, text: short(last) }].map((d) => ({ ...d, y: 9 })), text({ align: "center", fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
      ...[false, true].filter((strong) => !strong || named).map((strong) =>
        layer(front.filter((l) => weight(l.name) === strong), { type: "line", strokeWidth: strong ? 3.5 : 2, point: false }, { x: px("x"), y: px("y"), detail: words("name"), stroke: own("fill") })),
      layer(front, { type: "circle", size: 60, opacity: 1 }, { x: px("x"), y: px("y"), fill: own("fill"), tooltip }),
      ...[false, true].filter((strong) => !strong || named).flatMap((strong) => {
        const picked = names.map((n, i) => ({ n, i })).filter(({ n }) => weight(n) === strong), look = { fontSize: strong ? 13 : size, fontWeight: strong ? 600 : 400, color: named && !strong ? MUTED : INK };
        return [
          layer(picked.map(({ n, i }) => ({ x: left - 9, y: starts[i], text: say(was.get(n)!) })), text({ ...look, align: "right" }), { x: px("x"), y: px("y"), text: words() }),
          layer(picked.map(({ n, i }) => ({ x: right + 9, y: ends[i], text: `${fits(n, room - 14 - textWidth(` ${say(now.get(n)!)}`, 13), 13)} ${say(now.get(n)!)}` })), text(look), { x: px("x"), y: px("y"), text: words() }),
        ];
      }),
    ],
  };
}

function rank(rows: Row[], { width, height, title }: Size, say: (v: number) => string) {
  const times = [...new Set(rows.map((r) => r.x))], names = [...new Set(rows.map((r) => r.series!))], named = namedRow(title, names);
  const value = new Map(rows.map((r) => [`${r.x}|${r.series}`, r.y]));
  const order = times.map((t) => [...names].sort((a, b) => value.get(`${t}|${b}`)! - value.get(`${t}|${a}`)!));
  const last = times.length - 1, longest = Math.max(...names.map((n) => textWidth(n, 13)));
  const amounts = Math.max(...names.map((n) => textWidth(say(value.get(`${times[last]}|${n}`)!), 12))) + 10, withAmounts = width >= 420;
  const room = Math.min(width * 0.5, longest + 22 + (withAmounts ? amounts : 0)), left = 17, right = width - room;
  const step = (height - 34) / names.length, r = Math.min(11, step * 0.42);
  const x = (i: number) => left + (i * (right - left)) / last, y = (place: number) => step * (place + 0.5);
  const tone = (n: string) => (named ? (n === named ? BLUE : GREY) : COLOURS[names.indexOf(n)]);
  const dots = names.flatMap((n) => times.map((t, i) => ({ name: n, x: x(i), y: y(order[i].indexOf(n)), fill: tone(n), place: order[i].indexOf(n) + 1, when: writtenLabel(t), amount: say(value.get(`${t}|${n}`)!), end: i === 0 || i === last })));
  const tooltip = [["name", "Name"], ["when", "When"], ["amount", "Amount"]].map(([field, t]) => ({ field, type: "nominal", title: t }));
  const labels = times.map(short), marked = ticks(labels, right - left);
  const ends = dots.filter((d) => d.end), beads = last <= 12 ? dots.filter((d) => !d.end) : [];
  return {
    layer: [
      ...[false, true].filter((strong) => !strong || named).map((strong) =>
        layer(dots.filter((d) => (d.name === named) === strong), { type: "line", interpolate: "monotone", strokeWidth: strong ? 5 : named ? 2.5 : 3.5, strokeCap: "round" }, { x: px("x"), y: px("y"), detail: words("name"), stroke: own("fill") })),
      layer(beads, { type: "circle", size: 50, opacity: 1 }, { x: px("x"), y: px("y"), fill: own("fill"), tooltip }),
      layer(ends, { type: "circle", size: Math.PI * r * r, opacity: 1 }, { x: px("x"), y: px("y"), fill: own("fill"), tooltip }),
      // Dark numbers: white ones would be hard to read on the lighter colours.
      layer(ends.map((d) => ({ ...d, text: String(d.place), ink: d.fill === BLUE ? "#ffffff" : INK })), { ...text({ align: "center", fontSize: Math.min(12, r * 1.3), fontWeight: 600 }) }, { x: px("x"), y: px("y"), text: words(), color: own("ink") }),
      ...[false, true].map((strong) => layer(order[last].map((n, i) => ({ n, x: right + r + 6, y: y(i), text: fits(n, room - r - 8 - (withAmounts ? amounts : 0), 13) })).filter((d) => (d.n === named) === strong),
        text({ fontSize: 13, fontWeight: strong ? 600 : 500, color: named && !strong ? MUTED : INK }), { x: px("x"), y: px("y"), text: words() })),
      ...(withAmounts ? [layer(order[last].map((n, i) => ({ x: width, y: y(i), text: say(value.get(`${times[last]}|${n}`)!) })), text({ align: "right", color: MUTED }), { x: px("x"), y: px("y"), text: words() })] : []),
      // The first one stands a little to the right, where half of it would be cut off.
      layer(marked.map((i) => ({ x: Math.max(textWidth(labels[i], 12) / 2 + 1, x(i)), y: height - 10, text: labels[i] })), text({ align: "center", color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
    ],
  };
}

/** Whole squares for each share, 100 in all. What rounding leaves over goes to the shares that lost most by it. */
export function squares(shares: number[]): number[] {
  const total = shares.reduce((a, b) => a + b, 0), exact = shares.map((s) => (s / total) * 100), out = exact.map(Math.floor);
  const order = exact.map((e, i) => ({ i, lost: e - Math.floor(e) })).sort((a, b) => b.lost - a.lost);
  for (let n = 0, left = 100 - out.reduce((a, b) => a + b, 0); n < left; n++) out[order[n].i] += 1;
  return out;
}

function waffle(rows: Row[], { width, height }: Size, say: (v: number) => string) {
  const cell = Math.floor(Math.min(height, width * 0.5) / 10), top = (height - cell * 10) / 2, count = squares(rows.map((r) => r.y));
  const owner = count.flatMap((n, i) => Array<number>(n).fill(i));
  const boxes = owner.map((i, n) => ({ x: (n % 10) * cell, x2: (n % 10) * cell + cell - 2, y: top + Math.floor(n / 10) * cell, y2: top + Math.floor(n / 10) * cell + cell - 2, fill: COLOURS[i], name: rows[i].x, amount: say(rows[i].y) }));
  const x = cell * 10 + 22, room = width - x, step = Math.min(58, height / rows.length), start = height / 2 - (step * (rows.length - 1)) / 2;
  const big = Math.min(26, step * 0.46);
  const list = rows.map((r, i) => ({ x, tx: x + 12, y: start + i * step, up: start + i * step - big * 0.36, down: start + i * step + big * 0.55, fill: COLOURS[i], amount: say(r.y), name: fits(r.x, room - 12, 13) }));
  const tooltip = [{ field: "name", type: "nominal", title: "Part" }, { field: "amount", type: "nominal", title: "Share" }];
  return {
    layer: [
      layer(boxes, { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: own("fill"), tooltip }),
      layer(list.map((l) => ({ ...l, from: l.y - big * 0.8, to: l.y + big * 0.95, x2: l.x + 4 })), { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("from"), y2: { field: "to" }, fill: own("fill") }),
      layer(list, text({ fontSize: big, fontWeight: 600 }), { x: px("tx"), y: px("up"), text: words("amount") }),
      layer(list, text({ fontSize: Math.min(13, step * 0.32), color: MUTED }), { x: px("tx"), y: px("down"), text: words("name") }),
    ],
  };
}

function stripes(rows: Row[], { width, height }: Size, say: (v: number) => string) {
  const values = rows.map((r) => r.y), mean = values.reduce((a, b) => a + b, 0) / values.length, high = Math.max(...values), low = Math.min(...values);
  const wide = width / rows.length, top = 22, bottom = height - 42;
  // Each side of the average gets its whole range of colour.
  const level = (v: number) => (v >= mean ? (v - mean) / (high - mean || 1) : (v - mean) / (mean - low || 1));
  const bars = rows.map((r, i) => ({ x: i * wide, x2: (i + 1) * wide + 0.4, y: top, y2: bottom, level: level(r.y), when: writtenLabel(r.x), amount: say(r.y) }));
  const labels = rows.map((r) => short(r.x)), centre = (i: number) => (i + 0.5) * wide;
  const place = (i: number, label: string, size = 12) => { const half = textWidth(label, size) / 2; return Math.max(half, Math.min(width - half, centre(i))); };
  const peak = values.lastIndexOf(high), dip = values.indexOf(low);
  const notes = [{ i: peak, text: `Highest: ${say(high)}, ${labels[peak]}` }, { i: dip, text: `Lowest: ${say(low)}, ${labels[dip]}` }].map((n) => ({ ...n, x: place(n.i, n.text), y: 8, half: textWidth(n.text, 12) / 2 }));
  const shown = Math.abs(notes[0].x - notes[1].x) > notes[0].half + notes[1].half + 10 ? notes : notes.slice(0, 1);
  const scale = { type: "linear", domain: [-1, -0.5, 0, 0.5, 1], range: ["#0b4a94", "#6da7e4", "#f1f1ef", "#f28e5c", "#a3230c"], interpolate: "rgb" };
  const key = Array.from({ length: 5 }, (_, i) => ({ x: width / 2 - 45 + i * 18, x2: width / 2 - 27 + i * 18, y: height - 14, y2: height - 4, level: -1 + i / 2 }));
  const marked = ticks(labels, width - 30);
  return {
    layer: [
      layer(bars, { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: { field: "level", type: "quantitative", scale, legend: null }, tooltip: [{ field: "when", type: "nominal", title: "When" }, { field: "amount", type: "nominal", title: "Amount" }] }),
      layer(shown, text({ align: "center", fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
      layer(marked.map((i) => ({ x: place(i, labels[i]), y: bottom + 12, text: labels[i] })), text({ align: "center", color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      layer(key, { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: { field: "level", type: "quantitative", scale, legend: null } }),
      layer([{ x: width / 2 - 51, y: height - 9, text: "Below average" }], text({ align: "right", color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      layer([{ x: width / 2 + 51, y: height - 9, text: "Above average" }], text({ color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
    ],
  };
}

/** Round steps for a number axis. */
function steps(low: number, high: number, count = 4): number[] {
  const rough = (high - low) / count || 1, base = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 5, 10].map((m) => m * base).find((s) => s >= rough)!;
  const out = [];
  for (let v = Math.ceil(low / step - 1e-9) * step; v <= high + step * 1e-6; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/** The frame that lines share: a scale on the left and moments along the bottom. */
export function frame(values: number[], labels: string[], { width, height }: Size, right: number, top: number) {
  const low = Math.min(...values), high = Math.max(...values), pad = (high - low || Math.abs(high) || 1) * 0.06;
  const from = low >= 0 && low - pad < 0 ? 0 : low - pad, to = high + pad, bottom = height - 24;
  const y = (v: number) => bottom - ((v - from) / (to - from)) * (bottom - top);
  const grid = steps(from, to), name = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 6 });
  const left = Math.max(...grid.map((v) => textWidth(name(v), 12))) + 10, x = (i: number) => left + 6 + (i * (width - right - left - 12)) / Math.max(1, labels.length - 1);
  const marked = ticks(labels, x(labels.length - 1) - x(0));
  return {
    x, y,
    layers: [
      layer(grid.map((v) => ({ x: left, x2: width - right, y: y(v) })), { type: "rule", color: "#e7e7e7" }, { x: px("x"), x2: { field: "x2" }, y: px("y") }),
      layer(grid.map((v) => ({ x: left - 6, y: y(v), text: name(v) })), text({ align: "right", color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      layer(marked.map((i) => ({ x: x(i), y: height - 9, text: labels[i] })), text({ align: "center", color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
    ],
  };
}

function spotlight(rows: Row[], size: Size, say: (v: number) => string) {
  const years = [...new Set(rows.map((r) => r.series!))], times = [...new Set(rows.map((r) => r.x))];
  // "2026" is newer than "2025" however the rows are ordered. Other groups go by their order.
  if (years.every((y) => /^\d{4}$/.test(y))) years.sort();
  const now = years[years.length - 1], before = years[years.length - 2], older = years.slice(0, -2);
  const right = Math.max(textWidth(now, 14), textWidth(before, 12)) + 12;
  const { x, y, layers } = frame(rows.map((r) => r.y), times.map(short), size, right, 22);
  const dots = rows.map((r) => ({ name: r.series!, i: times.indexOf(r.x), x: x(times.indexOf(r.x)), y: y(r.y), when: r.x, amount: say(r.y) })).sort((a, b) => a.i - b.i);
  const of = (name: string) => dots.filter((d) => d.name === name), newest = of(now).at(-1)!, last = of(before).at(-1)!;
  const line = (values: object[], look: object) => layer(values, { type: "line", strokeCap: "round", strokeJoin: "round", ...look }, { x: px("x"), y: px("y"), detail: words("name") });
  const full = newest.i === times.length - 1, side = full ? spread([newest.y, last.y], 15, 22, size.height - 30) : [newest.y, last.y];
  const above = of(now).length < 2 || of(now).at(-2)!.y >= newest.y;
  const label = full ? newest.amount : `${now}: ${newest.amount}`, beside = !full && newest.x + 12 + textWidth(label, 13) * 1.05 < size.width;
  const oldest = older.length > 1 ? `Grey: ${older[0]} to ${older[older.length - 1]}` : `Grey: ${older[0]}`;
  return {
    layer: [
      ...layers,
      line(dots.filter((d) => older.includes(d.name)), { stroke: "#d2d2d2", strokeWidth: 1.5 }),
      line(of(before), { stroke: "#8b8b8b", strokeWidth: 2, strokeDash: [5, 3] }),
      line(of(now), { stroke: BLUE, strokeWidth: 3.5 }),
      layer(dots, { type: "circle", size: 160, opacity: 0 }, { x: px("x"), y: px("y"), tooltip: [["name", "Group"], ["when", "When"], ["amount", "Amount"]].map(([field, t]) => ({ field, type: "nominal", title: t })) }),
      layer([newest], { type: "circle", size: 90, opacity: 1, fill: BLUE }, { x: px("x"), y: px("y") }),
      ...halo([{ x: newest.x + (beside ? 8 : 0), y: newest.y + (above || beside ? -14 : 16), text: label }], text({ align: beside ? "left" : newest.x > size.width * 0.75 ? "right" : newest.x < size.width * 0.3 ? "left" : "center", fontSize: 13, fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
      ...(full ? [layer([{ x: newest.x + 10, y: side[0], text: now }], text({ fontSize: 14, fontWeight: 600, color: BLUE }), { x: px("x"), y: px("y"), text: words() })] : []),
      layer([{ x: last.x + 8, y: side[1], text: before }], text({ color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      layer([{ x: 0, y: 7, text: oldest }], text({ color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
    ],
  };
}

function gap(rows: Row[], size: Size, say: (v: number) => string) {
  const times = [...new Set(rows.map((r) => r.x))], [a, b] = [...new Set(rows.map((r) => r.series!))];
  const of = (name: string) => { const v = new Map(rows.filter((r) => r.series === name).map((r) => [r.x, r.y])); return times.map((t) => v.get(t)!); };
  const one = of(a), two = of(b), end = times.length - 1;
  const right = Math.max(textWidth(say(one[end]), 13), textWidth(say(two[end]), 13)) + 12;
  const { x, y, layers } = frame(rows.map((r) => r.y), times.map(short), size, right, 24);
  // The lines may cross between two moments, so the colour changes exactly where they do.
  const fills: { part: string; fill: string; x: number; y: number; y2: number }[] = [];
  let piece = 0, tone = "";
  for (let i = 0; i < end; i++) {
    const d = one[i] - two[i], e = one[i + 1] - two[i + 1], cross = d * e < 0 ? d / (d - e) : null;
    const add = (from: number, to: number, first: boolean) => {
      const fill = first ? "#cfe2f9" : "#fcdcc9";
      if (fill !== tone) { tone = fill; piece += 1; }
      for (const t of [from, to]) fills.push({ part: String(piece), fill, x: x(i + t), y: y(one[i] + (one[i + 1] - one[i]) * t), y2: y(two[i] + (two[i + 1] - two[i]) * t) });
    };
    if (cross === null) add(0, 1, d + e >= 0);
    else { add(0, cross, d > 0); add(cross, 1, e > 0); }
  }
  const side = spread([y(one[end]), y(two[end])], 15, 24, size.height - 30);
  const dots = [[a, one, BLUE], [b, two, ORANGE]].flatMap(([name, v, fill]) => (v as number[]).map((n, i) => ({ name: String(name), fill, x: x(i), y: y(n), when: writtenLabel(times[i]), amount: say(n) })));
  const wide = textWidth(a, 13) + 34, room = size.width - wide;
  return {
    layer: [
      ...layers.slice(0, 1),
      layer(fills, { type: "area", line: false, stroke: null }, { x: px("x"), y: px("y"), y2: { field: "y2" }, detail: words("part"), fill: own("fill") }),
      ...layers.slice(1),
      layer(dots, { type: "line", strokeWidth: 3, strokeCap: "round", strokeJoin: "round" }, { x: px("x"), y: px("y"), detail: words("name"), stroke: own("fill") }),
      layer(dots, { type: "circle", size: 160, opacity: 0 }, { x: px("x"), y: px("y"), tooltip: [["name", "Group"], ["when", "When"], ["amount", "Amount"]].map(([field, t]) => ({ field, type: "nominal", title: t })) }),
      layer([{ x: x(end) + 8, y: side[0], text: say(one[end]) }, { x: x(end) + 8, y: side[1], text: say(two[end]) }], text({ fontSize: 13, fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
      layer([{ x: 6, y: 8, fill: BLUE }, { x: wide + 6, y: 8, fill: ORANGE }], { type: "circle", size: 90, opacity: 1 }, { x: px("x"), y: px("y"), fill: own("fill") }),
      layer([{ x: 16, y: 8, text: a }, { x: wide + 16, y: 8, text: fits(b, room - 18, 13) }], text({ fontSize: 13 }), { x: px("x"), y: px("y"), text: words() }),
    ],
  };
}

/** One dot for each name along a scale, stacked where they crowd. The ones that matter are named. */
function swarm(rows: Row[], { width, height, title }: Size, say: (v: number) => string) {
  const values = rows.map((r) => r.y), order = [...values].sort((p, q) => p - q), low = order[0], high = order[order.length - 1];
  // Most huddle at one end, as with income: then each step to the right is a multiple.
  const uneven = low > 0 && high / order[order.length >> 1] > 5 && high / low > 30, scale = uneven ? Math.log10 : (v: number) => v;
  const pad = 12, from = scale(low), wide = scale(high) - from || 1, x = (v: number) => pad + ((scale(v) - from) / wide) * (width - pad * 2);
  const bottom = height - 24, top = 48, middle = (top + bottom) / 2, r = Math.max(2.5, Math.min(7, Math.sqrt(((width - pad * 2) * (bottom - top) * 0.16) / (rows.length * Math.PI))));
  const placed: { x: number; y: number }[] = [], at = new Map<string, { x: number; y: number }>();
  for (const row of [...rows].sort((p, q) => p.y - q.y)) {
    const here = x(row.y), near = placed.filter((p) => here - p.x < r * 2.1);
    let y = middle;
    for (let n = 0; n < 400; n++) {
      y = middle + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * r * 0.5;
      if (near.every((p) => (p.x - here) ** 2 + (p.y - y) ** 2 >= (r * 2.1) ** 2)) break;
    }
    y = Math.max(top, Math.min(bottom - r, y));
    placed.push({ x: here, y });
    at.set(row.x, { x: here, y });
  }
  const named = namedRow(title, rows.map((row) => row.x)), find = (v: number, from = rows) => from.find((row) => row.y === v)!.x;
  // PieBook's first readers want to know where their own country stands.
  const chosen = [...new Set([named, rows.some((row) => row.x === "Bangladesh") ? "Bangladesh" : null, find(high), find(low, [...rows].reverse())].filter((n): n is string => !!n))];
  const amount = new Map(rows.map((row) => [row.x, row.y]));
  const taken: { from: number; to: number; row: number }[] = [];
  const labels = chosen.flatMap((n) => {
    const spot = at.get(n)!, label = `${n} ${say(amount.get(n)!)}`, half = textWidth(label, 12) / 2 + 3, centre = Math.max(half, Math.min(width - half, spot.x));
    const line = [0, 1].find((l) => taken.every((t) => t.row !== l || centre + half < t.from || centre - half > t.to));
    if (line === undefined) return [];
    taken.push({ from: centre - half, to: centre + half, row: line });
    return [{ name: n, text: label, tx: centre, ty: 9 + line * 17, x: spot.x, y: spot.y - r, y2: 18 + line * 17 }];
  });
  const shown = labels.map((l) => l.name), dots = rows.map((row) => ({ name: row.x, amount: say(row.y), ...at.get(row.x)!, fill: row.x === (named ?? labels[0]?.name) ? ORANGE : shown.includes(row.x) ? BLUE : SOFT }));
  const marks = uneven ? Array.from({ length: 24 }, (_, i) => 10 ** (Math.floor(i / 2) - 4) * (i % 2 ? 3 : 1)).filter((v) => v >= low && v <= high) : steps(low, high, width < 400 ? 3 : 6);
  const axis = marks.map((v) => ({ x: x(v), y: height - 9, up: top - 6, y2: bottom, text: v.toLocaleString("en-US", { maximumFractionDigits: 6 }) }));
  const roomy = axis.filter((t, i) => !i || t.x - axis[i - 1].x > textWidth(t.text, 12) + 8);
  return {
    layer: [
      layer(axis, { type: "rule", color: "#ececec" }, { x: px("x"), y: px("up"), y2: { field: "y2" } }),
      layer(labels, { type: "rule", color: "#8b8b8b" }, { x: px("x"), y: px("y"), y2: { field: "y2" } }),
      layer([...dots].sort((p, q) => Number(shown.includes(p.name)) - Number(shown.includes(q.name))), { type: "circle", size: Math.PI * r * r, opacity: 1 },
        { x: px("x"), y: px("y"), fill: own("fill"), tooltip: [{ field: "name", type: "nominal", title: "Name" }, { field: "amount", type: "nominal", title: "Amount" }] }),
      layer(labels.map((l) => ({ ...l, x: l.tx, y: l.ty })), text({ align: "center", fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
      ...(uneven ? halo([{ x: pad + 8, y: 41, text: "Uneven steps" }], text({ color: MUTED }), { x: px("x"), y: px("y"), text: words() }) : []),
      layer(roomy, text({ align: "center", color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
    ],
  };
}

/** A function, because the two files use each other. */
const drawers = (): Record<Special, (rows: Row[], size: Size, say: (v: number) => string) => Record<string, unknown>> => ({ map, slope, rank, waffle, stripes, spotlight, swarm, gap, ...MORE });

/** Null for figures the chart library draws by itself. */
export function drawSpecial(figure: Pick<Figure, "data" | "chart_spec">, size: Size): Record<string, unknown> | null {
  const chart = specialOf(figure);
  if (!chart) return null;
  const rows = figure.data as Row[];
  // Every position is final, so the library may neither add an edge nor resize anything.
  return { width: Math.round(size.width), height: Math.round(size.height), padding: 0, autosize: { type: "none" }, ...drawers()[chart](rows, size, speller(rows.map((r) => r.y), figureMeasure(figure as Figure) ?? "")) };
}
