/**
 * Ten more figures, chosen from a list of 124 for what news needs: parts of a whole, flows, days, cycles, ages and places.
 * Drawn like the ones in figure-special.ts, with every position worked out here in pixels.
 */
import { BLUE, COLOURS, fits, GREY, halo, INK, layer, limits, MUTED, ORANGE, own, px, short, SOFT, spread, STEPS, text, ticks, words, type Row, type Size } from "./figure-special.ts";
import { writtenLabel } from "./figure-text.ts";
import { namedRow } from "./named-row.ts";
import { textWidth } from "./text-width.ts";

type Say = (v: number) => string;
const tip = (...fields: [string, string][]) => fields.map(([field, title]) => ({ field, type: "nominal", title }));
const NAME_AMOUNT = tip(["name", "Name"], ["amount", "Amount"]);
/** Any outline, drawn in pixels: at this size the library neither shrinks nor stretches it. */
const outline = (more: object = {}) => ({ type: "point", filled: true, size: 4, opacity: 1, strokeWidth: 0, ...more });
const shapes = (values: object[], more: object = {}, tooltip: object[] = NAME_AMOUNT) =>
  layer(values, outline(more), { x: px("x"), y: px("y"), shape: { field: "path", type: "nominal", scale: null, legend: null }, fill: own("fill"), tooltip });
const n1 = (v: number) => Math.round(v * 10) / 10;
/** Dark words on light colours, white ones on dark. */
const inkOn = (fill: string) => ([BLUE, "#008a17", "#6a4ce2", STEPS[3], STEPS[4], "#0f766e"].includes(fill) ? "#ffffff" : INK);
const legend = (names: string[], fills: string[], width: number, top = 7) => {
  let x = 0, line = 0;
  const items = names.map((name, i) => {
    const label = fits(name, width - 20, 12), wide = 15 + textWidth(label, 12) + 14;
    if (x && x + wide - 14 > width) { x = 0; line += 1; }
    const item = { x: x + 6, tx: x + 15, y: top + line * 17, text: label, fill: fills[i] };
    x += wide;
    return item;
  });
  return { height: (line + 1) * 17 + 4, layers: [layer(items, { type: "circle", size: 80, opacity: 1 }, { x: px("x"), y: px("y"), fill: own("fill") }), layer(items, text(), { x: px("tx"), y: px("y"), text: words() })] };
};

/** Boxes whose size is the amount, laid out so that they are as square as they can be. */
export function boxes(values: number[], width: number, height: number): { x: number; y: number; w: number; h: number }[] {
  const total = values.reduce((a, b) => a + b, 0), out: { x: number; y: number; w: number; h: number }[] = [];
  let [x, y, w, h] = [0, 0, width, height], left = total, i = 0;
  const worst = (row: number[], side: number, scale: number) => {
    const sum = row.reduce((a, b) => a + b, 0) * scale, depth = sum / side;
    return Math.max(...row.map((v) => { const long = (v * scale) / depth; return Math.max(long / depth, depth / long); }));
  };
  while (i < values.length) {
    const side = Math.min(w, h), scale = (w * h) / left, row = [values[i]];
    while (i + row.length < values.length && worst([...row, values[i + row.length]], side, scale) <= worst(row, side, scale)) row.push(values[i + row.length]);
    const sum = row.reduce((a, b) => a + b, 0), depth = (sum * scale) / side;
    let at = 0;
    for (const v of row) {
      const long = (v * scale) / depth;
      out.push(w >= h ? { x, y: y + at, w: depth, h: long } : { x: x + at, y, w: long, h: depth });
      at += long;
    }
    if (w >= h) { x += depth; w -= depth; } else { y += depth; h -= depth; }
    left -= sum;
    i += row.length;
  }
  return out;
}

function treemap(rows: Row[], { width, height, title }: Size, say: Say) {
  const rest = (r: Row) => /\bothers?$/i.test(r.x), order = [...rows].sort((a, b) => Number(rest(a)) - Number(rest(b)) || b.y - a.y), named = namedRow(title, rows.map((r) => r.x)), high = Math.max(...order.filter((r) => !rest(r)).map((r) => r.y));
  const cells = boxes(order.map((r) => r.y), width + 2, height + 2).map((b, i) => {
    const r = order[i], share = r.y / high, fill = rest(r) ? "#e4e4e4" : r.x === named || (!named && share > 0.7) ? STEPS[3] : share > 0.5 ? STEPS[2] : share > 0.15 ? STEPS[1] : STEPS[0];
    const room = b.w - 11, amount = say(r.y), size = Math.max(10, Math.min(17, Math.sqrt(b.w * b.h) / 7, (room / textWidth(r.x, 10)) * 10));
    const fitsName = textWidth(r.x, size) <= room && b.h > size + 7, both = fitsName && b.h > size * 2 + 14 && textWidth(amount, size) <= room;
    return { name: r.x, amount, x: b.x, x2: b.x + b.w - 2, y: b.y, y2: b.y + b.h - 2, fill, ink: inkOn(fill), tx: b.x + 6, ty: b.y + size * 0.6 + 5, vy: b.y + size * 1.8 + 7, size, label: fitsName ? r.x : "", value: both ? amount : "" };
  });
  const write = (field: string, y: string, weight: number) => cells.filter((c) => c[field as "label"]).map((c) => layer([c], text({ fontSize: c.size, fontWeight: weight }), { x: px("tx"), y: px(y), text: words(field), color: own("ink") }));
  return {
    layer: [
      layer(cells, { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: own("fill"), tooltip: NAME_AMOUNT }),
      ...write("label", "ty", 600), ...write("value", "vy", 500),
    ],
  };
}

/** Ribbons from origins on the left to destinations on the right, as thick as the amounts. */
function flow(rows: Row[], { width, height, title }: Size, say: Say) {
  const sum = (of: Row[]) => of.reduce((t, r) => t + r.y, 0);
  const from = [...new Set(rows.map((r) => r.series!))].sort((a, b) => sum(rows.filter((r) => r.series === b)) - sum(rows.filter((r) => r.series === a)));
  const to = [...new Set(rows.map((r) => r.x))].sort((a, b) => sum(rows.filter((r) => r.x === b)) - sum(rows.filter((r) => r.x === a)));
  const total = sum(rows), gapFrom = Math.min(12, (height * 0.25) / from.length), gapTo = Math.min(12, (height * 0.25) / to.length);
  const scale = (height - Math.max(gapFrom * (from.length - 1), gapTo * (to.length - 1)) - 4) / total;
  const room = Math.min(width * 0.3, Math.max(...from.map((n) => textWidth(n, 12))) + 14), roomTo = Math.min(width * 0.34, Math.max(...to.map((n) => textWidth(`${n} ${say(sum(rows.filter((r) => r.x === n)))}`, 12))) * 1.05 + 14);
  const left = room, right = width - roomTo, bar = 8, named = namedRow(title, from) ?? namedRow(title, to);
  const stack = (names: string[], gap: number, of: (n: string) => Row[]) => {
    let y = (height - total * scale - gap * (names.length - 1)) / 2;
    return new Map(names.map((n) => { const at = { y, h: sum(of(n)) * scale, used: 0 }; y += at.h + gap; return [n, at]; }));
  };
  const starts = stack(from, gapFrom, (n) => rows.filter((r) => r.series === n)), ends = stack(to, gapTo, (n) => rows.filter((r) => r.x === n));
  const ribbons = from.flatMap((s, i) => to.flatMap((d) => rows.filter((r) => r.series === s && r.x === d).map((r) => {
    const a = starts.get(s)!, b = ends.get(d)!, h = r.y * scale, y0 = a.y + a.used, y1 = b.y + b.used, x0 = left + bar, x1 = right - bar, mid = (x0 + x1) / 2;
    a.used += h; b.used += h;
    const path = `M${n1(x0)} ${n1(y0)}C${n1(mid)} ${n1(y0)} ${n1(mid)} ${n1(y1)} ${n1(x1)} ${n1(y1)}L${n1(x1)} ${n1(y1 + h)}C${n1(mid)} ${n1(y1 + h)} ${n1(mid)} ${n1(y0 + h)} ${n1(x0)} ${n1(y0 + h)}Z`;
    return { x: 0, y: 0, path, fill: named && s !== named && d !== named ? GREY : COLOURS[i], name: `${s} to ${d}`, amount: say(r.y) };
  })));
  const labelsOf = (names: string[], spots: Map<string, { y: number; h: number }>) => spread(names.map((n) => spots.get(n)!.y + spots.get(n)!.h / 2), 14, 7, height - 7);
  const leftY = labelsOf(from, starts), rightY = labelsOf(to, ends);
  const look = (n: string) => text({ fontWeight: n === named ? 600 : 500 });
  return {
    layer: [
      shapes(ribbons, { opacity: 0.45 }),
      layer([...from.map((n, i) => ({ x: left, x2: left + bar, ...pick(starts.get(n)!), fill: COLOURS[i] })), ...to.map((n) => ({ x: right - bar, x2: right, ...pick(ends.get(n)!), fill: "#4a4a4a" }))], { type: "rect", stroke: null },
        { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: own("fill") }),
      ...from.map((n, i) => layer([{ x: left - 7, y: leftY[i], text: fits(n, room - 9, 12) }], { ...look(n), align: "right" }, { x: px("x"), y: px("y"), text: words() })),
      ...to.map((n, i) => { const amount = say(sum(rows.filter((r) => r.x === n))); return layer([{ x: right + 7, y: rightY[i], text: `${fits(n, roomTo - 12 - textWidth(` ${amount}`, 12), 12)} ${amount}` }], look(n), { x: px("x"), y: px("y"), text: words() }); }),
    ],
  };
}
const pick = ({ y, h }: { y: number; h: number }) => ({ y, y2: y + Math.max(h, 1) });

/** A smooth way through points, without overshooting them. */
function curve(points: [number, number][]): string {
  let out = `${n1(points[0][0])} ${n1(points[0][1])}`;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], mid = (a[0] + b[0]) / 2;
    out += `C${n1(mid)} ${n1(a[1])} ${n1(mid)} ${n1(b[1])} ${n1(b[0])} ${n1(b[1])}`;
  }
  return out;
}

const table = (rows: Row[]) => {
  const times = [...new Set(rows.map((r) => r.x))], names = [...new Set(rows.map((r) => r.series!))], value = new Map(rows.map((r) => [`${r.x}|${r.series}`, r.y]));
  return { times, names, at: (t: string, n: string) => value.get(`${t}|${n}`)! };
};
const alongBottom = (labels: string[], x: (i: number) => number, height: number, width: number, edge = Infinity) =>
  layer(ticks(labels, width).map((i) => ({ x: Math.min(edge - textWidth(labels[i], 12) / 2 - 1, Math.max(textWidth(labels[i], 12) / 2 + 1, x(i))), y: height - 8, text: labels[i] })), text({ align: "center", color: MUTED }), { x: px("x"), y: px("y"), text: words() });

/** Parts that swell and shrink around a middle line. */
function stream(rows: Row[], { width, height }: Size, say: Say) {
  const { times, names, at } = table(rows), top = legend(names, COLOURS, width), bottom = height - 22;
  const totals = times.map((t) => names.reduce((s, n) => s + at(t, n), 0)), high = Math.max(...totals), scale = (bottom - top.height - 4) / high, middle = (top.height + bottom) / 2 + 2;
  const right = textWidth(say(totals[totals.length - 1]), 12), x = (i: number) => 1 + (i * (width - 2)) / (times.length - 1);
  const upper = totals.map((t) => middle - (t * scale) / 2);
  const bands = names.map((n, k) => {
    const start = [...upper];
    times.forEach((t, i) => { upper[i] += at(t, n) * scale; });
    const over = start.map((y, i): [number, number] => [x(i), y]), under = upper.map((y, i): [number, number] => [x(i), y]).reverse();
    return { x: 0, y: 0, fill: COLOURS[k], path: `M${curve(over)}L${curve(under)}Z`, name: n, amount: `${say(at(times[times.length - 1], n))} in ${writtenLabel(times[times.length - 1])}` };
  });
  // How much the widest place stands for, because a stream has no scale.
  const peak = totals.indexOf(high), note = `${say(high)} in all`, half = textWidth(note, 12) / 2;
  const mark = { x: x(peak), tx: Math.max(half + 2, Math.min(width - half - 2, x(peak))), y: middle - (high * scale) / 2, y2: middle + (high * scale) / 2 };
  return {
    layer: [
      ...top.layers, shapes(bands, { stroke: "#ffffff", strokeWidth: 1 }),
      layer([mark], { type: "rule", color: "#ffffff", strokeDash: [3, 3] }, { x: px("x"), y: px("y"), y2: { field: "y2" } }),
      ...halo([{ x: right ? mark.tx : mark.tx, y: mark.y2 + 1 > bottom - 8 ? bottom - 8 : mark.y2, text: note }], text({ align: "center", fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
      alongBottom(times.map(short), x, height, width - 24, width),
    ],
  };
}

/** One small mountain for each group, one behind the other. All have the same scale. Each stands on its own lowest number, unless all start near zero. */
function ridges(rows: Row[], { width, height, title }: Size, say: Say) {
  const { times, names, at } = table(rows), values = rows.map((r) => r.y), least = Math.min(...values), zero = least >= 0 && least < Math.max(...values) * 0.15;
  const range = (n: string) => { const own = times.map((t) => at(t, n)); return { low: zero ? 0 : Math.min(...own), least: Math.min(...own), high: Math.max(...own) }; }, tallest = Math.max(...names.map((n) => range(n).high - range(n).low)) || 1;
  const told = (n: string) => (zero ? say(range(n).high) : `${say(range(n).least)} to ${say(range(n).high)}`);
  const room = Math.min(width * 0.34, Math.max(...names.map((n) => textWidth(n, 12))) + 12), right = Math.max(...names.map((n) => textWidth(told(n), 12))) + 12;
  const step = (height - 26) / (names.length + 0.9), tall = step * 1.75, x = (i: number) => room + (i * (width - room - right)) / (times.length - 1), named = namedRow(title, names);
  const hills = names.map((n, k) => {
    const base = 4 + step * (k + 1.75), { low, high: peak } = range(n), y = (v: number) => base - ((v - low) / tallest) * tall, top = times.findIndex((t) => at(t, n) === peak);
    const line = times.map((t, i): [number, number] => [x(i), y(at(t, n))]), fill = named ? (n === named ? BLUE : "#cbd5e1") : COLOURS[k];
    return { n, base, fill, path: `M${n1(x(0))} ${n1(base)}L${curve(line)}L${n1(x(times.length - 1))} ${n1(base)}Z`, line: `M${curve(line)}`, peak, px: x(top), py: y(peak), when: times[top] };
  });
  return {
    layer: [
      ...hills.flatMap((h) => [
        shapes([{ x: 0, y: 0, path: h.path, fill: h.fill, name: h.n, amount: `up to ${say(h.peak)}, ${writtenLabel(h.when)}` }], { opacity: 0.82, stroke: "#ffffff", strokeWidth: 1.5 }),
        layer([{ x: room, x2: width - right, y: h.base }], { type: "rule", color: "#d9d9d9" }, { x: px("x"), x2: { field: "x2" }, y: px("y") }),
        layer([{ x: h.px, y: h.py }], { type: "circle", size: 34, fill: INK, opacity: 1 }, { x: px("x"), y: px("y") }),
        layer([{ x: 0, y: h.base - 7, text: fits(h.n, room - 8, 12) }], text({ fontWeight: h.n === named ? 600 : 500 }), { x: px("x"), y: px("y"), text: words() }),
        layer([{ x: width, y: h.base - 7, text: told(h.n) }], text({ align: "right", fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
      ]),
      alongBottom(times.map(short), x, height, width - room - right),
      layer([{ x: width, y: height - 8, text: zero ? "Highest" : "Low to high" }], text({ align: "right", color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
    ],
  };
}

const DAY = 24 * 3600_000;
/** One square for each day, a column for each week. On a phone, a long year is folded into two halves. */
function calendar(rows: Row[], { width, height }: Size, say: Say) {
  const days = rows.map((r) => ({ ...r, time: Date.parse(r.x) })).sort((a, b) => a.time - b.time), week = (t: number) => Math.floor((t / DAY + 3) / 7); // weeks begin on Monday
  const first = week(days[0].time), weeks = week(days[days.length - 1].time) - first + 1, left = 32, cuts = limits(rows.map((r) => r.y));
  const folds = width < 480 && weeks > 32 ? 2 : 1, wide = Math.ceil(weeks / folds), head = 18;
  const cell = Math.min((width - left) / wide, (height - 20 - 20 - head * folds) / (7 * folds), 26), used = 20 + folds * (head + cell * 7) + 20, top = Math.max(0, (height - used) / 2);
  const start = left + Math.max(0, (width - left - cell * wide) / 2), gap = cell > 9 ? 2 : 1, rowTop = (fold: number) => top + 20 + head + fold * (head + cell * 7);
  const colour = (v: number) => STEPS[Math.round((cuts.filter((c) => v >= c).length * (STEPS.length - 1)) / Math.max(1, cuts.length))];
  const place = (t: number) => { const w = week(t) - first, fold = Math.floor(w / wide); return { x: start + (w % wide) * cell, y: rowTop(fold) + ((Math.floor(t / DAY) + 3) % 7) * cell, fold }; };
  const squares = days.map((d) => { const p = place(d.time); return { ...p, x2: p.x + cell - gap, y2: p.y + cell - gap, fill: colour(d.y), name: writtenDay(d.x), amount: say(d.y) }; });
  const peak = days.reduce((a, d) => (d.y > a.y ? d : a)), spot = place(peak.time), note = `Highest: ${say(peak.y)}, ${writtenDay(peak.x)}`;
  // A month's name stands over the first week that begins in it.
  const months = days.filter((d, i) => i === 0 || d.x.slice(0, 7) !== days[i - 1].x.slice(0, 7)).map((d) => { const p = place(d.time); return { x: p.x, y: rowTop(p.fold) - 8, fold: p.fold, text: short(`${d.x.slice(0, 7)}-01`).split(" ")[1] }; })
    .filter((m, i, all) => m.x + textWidth(m.text, 12) <= width + 2 && (i === all.length - 1 || all[i + 1].fold !== m.fold || all[i + 1].x - m.x > textWidth(m.text, 12) + 4));
  const below = top + used - 7, key = STEPS.map((fill, i) => ({ x: width / 2 - 40 + i * 16, x2: width / 2 - 26 + i * 16, y: below - 5, y2: below + 5, fill }));
  const weekdays = Array.from({ length: folds }, (_, f) => ["Mon", "", "Wed", "", "Fri"].map((t, i) => ({ x: start - 5, y: rowTop(f) + (i + 0.5) * cell, text: t }))).flat().filter((d) => d.text);
  return {
    layer: [
      layer([{ x: 0, y: top + 8, text: note }], text({ fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
      layer(months, text({ color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      layer(weekdays, text({ align: "right", fontSize: cell < 10 ? 9 : 11, color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      layer(squares, { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: own("fill"), tooltip: tip(["name", "Day"], ["amount", "Amount"]) }),
      layer([{ x: spot.x - 1, x2: spot.x + cell - gap + 1, y: spot.y - 1, y2: spot.y + cell - gap + 1 }], { type: "rect", fill: null, stroke: ORANGE, strokeWidth: 2 }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" } }),
      layer(key, { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: own("fill") }),
      layer([{ x: width / 2 - 46, y: below, text: `Under ${plain(cuts[0] ?? peak.y)}` }], text({ align: "right", color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      layer([{ x: width / 2 + 46, y: below, text: `${plain(cuts[cuts.length - 1] ?? peak.y)} or more` }], text({ color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
    ],
  };
}
const plain = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const writtenDay = (d: string) => `${short(d)} ${d.slice(0, 4)}`;

/** Moments of a cycle around a clock. The area of a petal is the amount, so a long one doesn't look larger than it is. */
function rose(rows: Row[], { width, height, title }: Size, say: Say) {
  const high = Math.max(...rows.map((r) => r.y)), r = Math.min(height / 2 - 18, width / 2 - 46), cx = width / 2, cy = height / 2, turn = (Math.PI * 2) / rows.length, inner = r * 0.12;
  const length = (v: number) => Math.sqrt(inner ** 2 + (v / high) * (r ** 2 - inner ** 2)), named = namedRow(title, rows.map((x) => x.x)) ?? rows.find((x) => x.y === high)!.x;
  const point = (a: number, d: number) => `${n1(cx + Math.sin(a) * d)} ${n1(cy - Math.cos(a) * d)}`;
  const petals = rows.map((row, i) => {
    const a = i * turn - turn / 2 + 0.02, b = a + turn - 0.04, d = length(row.y);
    return { x: 0, y: 0, name: row.x, amount: say(row.y), fill: row.x === named ? ORANGE : row.y > high * 0.75 ? STEPS[3] : row.y > high * 0.5 ? STEPS[2] : STEPS[1],
      path: `M${point(a, inner)}L${point(a, d)}A${n1(d)} ${n1(d)} 0 0 1 ${point(b, d)}L${point(b, inner)}A${n1(inner)} ${n1(inner)} 0 0 0 ${point(a, inner)}Z` };
  });
  const names = rows.map((row, i) => { const a = i * turn, d = r + 11; return { x: cx + Math.sin(a) * d, y: cy - Math.cos(a) * d, text: rows.length > 12 && i % 2 ? "" : row.x.length > 9 && rows.length > 6 ? row.x.slice(0, 3) : row.x, side: Math.abs(Math.sin(a)) < 0.3 ? "center" : Math.sin(a) > 0 ? "left" : "right", on: row.x === named }; }).filter((n) => n.text);
  const ends = [rows.find((x) => x.x === named)!, rows.reduce((a, b) => (b.y < a.y ? b : a))].filter((x, i, all) => all.indexOf(x) === i);
  const wide = width > 520, side = wide ? cx + r + 60 : 0;
  return {
    layer: [
      layer([1, 0.5].map((s) => ({ x: cx, y: cy, size: (Math.PI * (length(high * s) * 2) ** 2) / 4 })), { type: "circle", fill: null, stroke: "#dedede", opacity: 1 }, { x: px("x"), y: px("y"), size: own("size", "quantitative") }),
      shapes(petals),
      ...["center", "left", "right"].flatMap((align) => [true, false].map((on) => layer(names.filter((n) => n.side === align && n.on === on), text({ align, color: on ? INK : MUTED, fontWeight: on ? 600 : 400 }), { x: px("x"), y: px("y"), text: words() }))),
      // Exact numbers for the two that matter: beside the rose, or in the lower corners on a phone.
      ...ends.flatMap((e, i) => [
        layer([{ x: wide ? side : i ? width : 0, y: wide ? cy - 30 + i * 52 : height - 20, text: say(e.y) }], text({ align: !wide && i ? "right" : "left", fontSize: wide ? 24 : 14, fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
        layer([{ x: wide ? side : i ? width : 0, y: wide ? cy - 11 + i * 52 : height - 6, text: wide ? `${e.x}, ${i ? "lowest" : e.y === high ? "highest" : "in the headline"}` : e.x }], text({ align: !wide && i ? "right" : "left", color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      ]),
    ],
  };
}

/** Two groups back to back, usually men and women, with the youngest at the bottom. */
function pyramid(rows: Row[], { width, height }: Size, say: Say) {
  const { times, names, at } = table(rows), high = Math.max(...rows.map((r) => r.y)), middle = Math.max(...times.map((t) => textWidth(t, 11))) + 14, top = 22, step = (height - top - 2) / times.length;
  const number = Math.max(...rows.map((r) => textWidth(say(r.y), 11))) + 6, long = (width - middle) / 2 - number, tone = [BLUE, ORANGE];
  const bars = times.flatMap((t, i) => names.map((n, k) => {
    const y = height - 2 - (i + 1) * step, w = (at(t, n) / high) * long, inner = k ? width / 2 + middle / 2 : width / 2 - middle / 2;
    return { x: k ? inner : inner - w, x2: k ? inner + w : inner, y: y + step * 0.08, y2: y + step * 0.92, fill: tone[k], name: `${n}, ${t}`, amount: say(at(t, n)), vx: k ? inner + w + 4 : inner - w - 4, vy: y + step / 2, k };
  }));
  // Every number when there is room, otherwise the largest on each side.
  const told = bars.filter((b) => step >= 13 || b.amount === say(Math.max(...times.map((t) => at(t, names[b.k])))));
  const every = Math.ceil(12 / step);
  return {
    layer: [
      layer(names.map((n, k) => ({ x: k ? width / 2 + middle / 2 : width / 2 - middle / 2, y: 8, text: n, k, fill: tone[k] })).slice(0, 1), text({ align: "right", fontWeight: 600, fontSize: 13 }), { x: px("x"), y: px("y"), text: words() }),
      layer([{ x: width / 2 + middle / 2, y: 8, text: names[1] }], text({ fontWeight: 600, fontSize: 13 }), { x: px("x"), y: px("y"), text: words() }),
      layer(bars, { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: own("fill"), tooltip: NAME_AMOUNT }),
      layer(times.map((t, i) => ({ x: width / 2, y: height - 2 - (i + 0.5) * step, text: i % every ? "" : t })), text({ align: "center", fontSize: 11, color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      ...[0, 1].map((k) => layer(told.filter((b) => b.k === k).map((b) => ({ x: b.vx, y: b.vy, text: b.amount })), text({ align: k ? "left" : "right", fontSize: 11, fontWeight: 500 }), { x: px("x"), y: px("y"), text: words() })),
    ],
  };
}

/** Where each step begins and ends, and the scale. When the changes are small beside the total, it starts above zero and says so. */
function levels(rows: Row[]) {
  const last = rows.length - 1;
  let sum = 0;
  const steps = rows.map((r, i) => { const from = i === 0 || i === last ? 0 : sum, to = i === last ? r.y : from + r.y; sum = to; return { r, from, to, total: i === 0 || i === last }; });
  const ends = steps.flatMap((s) => (s.total ? [s.to] : [s.from, s.to])), high = Math.max(...ends), least = Math.min(...ends);
  return { steps, high, cut: least > 0 && high - least < high * 0.45 ? least - (high - least) * 0.35 : Math.min(0, least) };
}

/** From a start, through what was added and taken away, to the end. */
function waterfall(rows: Row[], size: Size, say: Say) {
  const { width, height } = size;
  if (width < 480) return fallAcross(rows, size, say);
  const { steps, high, cut } = levels(rows);
  const wide = width / rows.length, room = Math.max(1, Math.min(3, Math.ceil(Math.max(...rows.map((r) => textWidth(r.x, 11))) / (wide - 6)))), top = 20, bottom = height - 8 - room * 13 - (cut > 0 ? 14 : 0);
  const y = (v: number) => bottom - ((Math.max(v, cut) - cut) / (high - cut || 1)) * (bottom - top);
  const bars = steps.map((s, i) => { const a = y(s.from), b = y(s.to), up = s.to >= s.from; return { x: i * wide + wide * 0.12, x2: (i + 1) * wide - wide * 0.12, y: Math.min(a, b), y2: Math.max(a, b, Math.min(a, b) + 1.5), fill: s.total ? "#4a4a4a" : up ? BLUE : ORANGE, name: s.r.x, amount: `${!s.total && s.r.y > 0 ? "+" : ""}${say(s.r.y)}`, cx: (i + 0.5) * wide, ty: Math.min(a, b) - 9, level: b }; });
  const small = bars.some((b) => textWidth(b.amount, 12) > wide - 2);
  const lines = rows.flatMap((r, i) => {
    const out: string[] = [];
    for (const word of r.x.split(" ")) { const next = out.length ? `${out[out.length - 1]} ${word}` : word; if (out.length && textWidth(next, 11) <= wide - 4) out[out.length - 1] = next; else out.push(word); }
    return out.slice(0, room).map((t, k) => ({ x: (i + 0.5) * wide, y: bottom + 11 + k * 13, text: fits(t, wide - 2, 11) }));
  });
  return {
    layer: [
      layer([{ x: 0, x2: width, y: bottom }], { type: "rule", color: "#b8b8b8" }, { x: px("x"), x2: { field: "x2" }, y: px("y") }),
      layer(bars.slice(0, -1).map((b, i) => ({ x: b.x2, x2: bars[i + 1].x, y: b.level })), { type: "rule", color: "#8b8b8b", strokeDash: [3, 2] }, { x: px("x"), x2: { field: "x2" }, y: px("y") }),
      layer(bars, { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: own("fill"), tooltip: NAME_AMOUNT }),
      layer(bars.map((b) => ({ ...b, text: b.amount })), text({ align: "center", fontWeight: 600, fontSize: small ? 10 : 12 }), { x: px("cx"), y: px("ty"), text: words() }),
      layer(lines, text({ align: "center", fontSize: 11, color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
      ...(cut > 0 ? [layer([{ x: 0, y: height - 6, text: "The scale does not start at zero" }], text({ fontSize: 11, color: MUTED }), { x: px("x"), y: px("y"), text: words() })] : []),
    ],
  };
}

/** The same on a phone: a row for each step, so that every name has room. */
function fallAcross(rows: Row[], { width, height }: Size, say: Say) {
  const { steps, high, cut } = levels(rows), foot = cut > 0 ? 16 : 0, step = (height - foot) / rows.length, size = Math.min(12, step * 0.7);
  const room = Math.min(width * 0.44, Math.max(...rows.map((r) => textWidth(r.x, size))) + 8), amount = (s: (typeof steps)[number]) => `${!s.total && s.r.y > 0 ? "+" : ""}${say(s.r.y)}`;
  const right = Math.max(...steps.map((s) => textWidth(amount(s), size))) + 8, x = (v: number) => room + ((Math.max(v, cut) - cut) / (high - cut || 1)) * (width - room - right);
  const bars = steps.map((s, i) => { const a = x(s.from), b = x(s.to); return { x: Math.min(a, b), x2: Math.max(a, b, Math.min(a, b) + 1.5), y: i * step + step * 0.14, y2: (i + 1) * step - step * 0.14, cy: (i + 0.5) * step, fill: s.total ? "#4a4a4a" : s.to >= s.from ? BLUE : ORANGE, name: s.r.x, amount: amount(s), label: fits(s.r.x, room - 6, size), level: b }; });
  return {
    layer: [
      layer(bars.slice(0, -1).map((b, i) => ({ x: b.level, y: b.y2, y2: bars[i + 1].y })), { type: "rule", color: "#8b8b8b" }, { x: px("x"), y: px("y"), y2: { field: "y2" } }),
      layer(bars, { type: "rect", stroke: null }, { x: px("x"), x2: { field: "x2" }, y: px("y"), y2: { field: "y2" }, fill: own("fill"), tooltip: NAME_AMOUNT }),
      layer(bars.map((b) => ({ ...b, x: 0 })), text({ fontSize: size, fontWeight: 500 }), { x: px("x"), y: px("cy"), text: words("label") }),
      layer(bars.map((b) => ({ ...b, x: b.x2 + 4 })), text({ fontSize: size, fontWeight: 600 }), { x: px("x"), y: px("cy"), text: words("amount") }),
      ...(cut > 0 ? [layer([{ x: 0, y: height - 6, text: "The scale does not start at zero" }], text({ fontSize: 11, color: MUTED }), { x: px("x"), y: px("y"), text: words() })] : []),
    ],
  };
}

/** Someone standing, about 10 wide and 24 high, from the middle. */
const PERSON = "M0 -12A3.6 3.6 0 1 1 -0.01 -12ZM-3 -3.6L3 -3.6A2.4 2.4 0 0 1 5.4 -1.2L5.4 5L3.4 5L3.4 12L0.6 12L0.6 6L-0.6 6L-0.6 12L-3.4 12L-3.4 5L-5.4 5L-5.4 -1.2A2.4 2.4 0 0 1 -3 -3.6Z";
/** Rows of people, each standing for a round number. */
function icons(rows: Row[], { width, height, title }: Size, say: Say) {
  const high = Math.max(...rows.map((r) => r.y)), room = Math.min(width * 0.36, Math.max(...rows.map((r) => textWidth(r.x, 12))) + 12), amounts = Math.max(...rows.map((r) => textWidth(say(r.y), 13))) + 12;
  const step = (height - 20) / rows.length, tall = Math.min(26, step * 0.8), wide = tall * 0.56, most = Math.max(4, Math.min(20, Math.floor((width - room - amounts) / wide)));
  const rough = high / most, base = 10 ** Math.floor(Math.log10(rough)), unit = [1, 2, 2.5, 5, 10].map((m) => m * base).find((u) => u >= rough * 0.999)!, named = namedRow(title, rows.map((r) => r.x));
  const people = rows.flatMap((r, i) => Array.from({ length: r.y > 0 ? Math.max(1, Math.round(r.y / unit)) : 0 }, (_, n) => ({ x: room + (n + 0.5) * wide, y: (i + 0.5) * step, fill: named ? (r.x === named ? BLUE : SOFT) : BLUE, name: r.x, amount: say(r.y) })));
  return {
    layer: [
      layer(people, { type: "point", shape: PERSON, filled: true, opacity: 1, strokeWidth: 0, size: 4 * (tall / 24) ** 2 }, { x: px("x"), y: px("y"), fill: own("fill"), tooltip: NAME_AMOUNT }),
      ...rows.flatMap((r, i) => [
        layer([{ x: 0, y: (i + 0.5) * step, text: fits(r.x, room - 8, 12) }], text({ fontWeight: r.x === named ? 600 : 500 }), { x: px("x"), y: px("y"), text: words() }),
        layer([{ x: room + people.filter((p) => p.name === r.x).length * wide + 7, y: (i + 0.5) * step, text: say(r.y) }], text({ fontSize: 13, fontWeight: 600 }), { x: px("x"), y: px("y"), text: words() }),
      ]),
      layer([{ x: 0, y: height - 7, text: `One figure stands for ${plain(unit)}` }], text({ color: MUTED }), { x: px("x"), y: px("y"), text: words() }),
    ],
  };
}

/** Circles on their countries. For totals, where a filled map would make large countries look important. */
function bubblemap(rows: Row[], { width, height, title, world = [] }: Size, say: Say) {
  const known = new Map(rows.map((r) => [r.x.toLowerCase(), r])), found = world.map((l) => ({ l, row: l.names.map((n) => known.get(n.toLowerCase())).find(Boolean) })).filter((f): f is { l: (typeof world)[number]; row: Row } => !!f.row);
  const lon = found.map((f) => f.l.at[0]), lat = found.map((f) => f.l.at[1]), near = found.length > 0 && Math.max(...lon) - Math.min(...lon) < 110 && Math.max(...lat) - Math.min(...lat) < 80;
  // Part of the world when all circles lie in one part of it. Mercator keeps shapes familiar there.
  const up = (d: number) => Math.log(Math.tan(Math.PI / 4 + (d * Math.PI) / 360)), rad = (d: number) => (d * Math.PI) / 180;
  const box = near ? { w: rad(Math.max(...lon) - Math.min(...lon) + 26), h: up(Math.min(78, Math.max(...lat) + 11)) - up(Math.max(-60, Math.min(...lat) - 11)), x: (Math.max(...lon) + Math.min(...lon)) / 2, y: (up(Math.min(78, Math.max(...lat) + 11)) + up(Math.max(-60, Math.min(...lat) - 11))) / 2 } : null;
  const scale = box ? Math.min(width / box.w, height / box.h) : Math.min(width / 5.42, height / 2.44);
  const projection = box ? { type: "mercator", scale, translate: [width / 2 - rad(box.x) * scale, height / 2 + box.y * scale] } : { type: "equalEarth", scale, translate: [width / 2, height * 0.575] };
  const high = Math.max(...rows.map((r) => r.y)), biggest = Math.min(width, height * 2) * (near ? 0.075 : 0.055), named = namedRow(title, rows.map((r) => r.x));
  const order = [...found].sort((a, b) => b.row.y - a.row.y), at = { longitude: { field: "lon", type: "quantitative" }, latitude: { field: "lat", type: "quantitative" } };
  const circles = order.map(({ l, row }) => { const r = Math.max(2, Math.sqrt(row.y / high) * biggest); return { lon: l.at[0], lat: l.at[1], size: Math.PI * r * r, r, fill: row.x === (named ?? order[0].row.x) ? ORANGE : BLUE, name: row.x, amount: say(row.y) }; });
  // Names for the largest and the one in the headline, unless they would cover each other.
  const taken: { x: number; y: number; w: number }[] = [], flat = (c: (typeof circles)[number]) => (box ? { x: width / 2 + (rad(c.lon) - rad(box.x)) * scale, y: height / 2 - (up(c.lat) - box.y) * scale } : { x: width / 2 + rad(c.lon) * scale * 0.86, y: height * 0.575 - rad(c.lat) * scale * 1.02 });
  const labels = [...circles.filter((c) => c.name === named), ...circles.filter((c) => c.name !== named)].slice(0, 9).flatMap((c) => {
    const p = flat(c), label = `${c.name} ${c.amount}`, w = textWidth(label, 12), left = p.x + c.r + 6 + w > width, x = left ? p.x - c.r - 5 - w : p.x + c.r + 5;
    if (x < 0 || taken.some((t) => Math.abs(t.y - p.y) < 14 && x < t.x + t.w + 4 && t.x < x + w + 4)) return [];
    taken.push({ x, y: p.y, w });
    return [{ ...c, text: label, left, dx: (c.r + 5) * (left ? -1 : 1), bold: c.name === named }];
  }).slice(0, width < 420 ? 5 : 8);
  return {
    projection,
    layer: [
      layer(world.filter((l) => l.shape).map((l) => ({ type: "Feature", geometry: { type: "MultiPolygon", coordinates: l.shape } })), { type: "geoshape", fill: "#e6e6e6", stroke: "#ffffff", strokeWidth: 0.6, clip: true }, {}),
      layer(circles, { type: "circle", opacity: 0.72, stroke: "#ffffff", strokeWidth: 1 }, { ...at, size: own("size", "quantitative"), fill: own("fill"), tooltip: NAME_AMOUNT }),
      ...labels.flatMap((l) => halo([l], text({ align: l.left ? "right" : "left", dx: l.dx, fontWeight: l.bold ? 600 : 500 }), { ...at, text: words() })),
    ],
  };
}

export const MORE = { treemap, icons, flow, pyramid, waterfall, bubblemap, stream, calendar, rose, ridges };
