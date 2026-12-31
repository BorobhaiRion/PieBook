import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as vega from "vega";
import type { TopLevelSpec } from "vega-lite";
import { chartTheme, fitHeight } from "../src/lib/chart-theme.ts";
import { buildFigure, chartOf, parseRows, SPECIAL, toForm, type Row, type Special } from "../src/lib/figure.ts";
import { withLook } from "../src/lib/figure-look.ts";
import { limits, spread, squares, type Land } from "../src/lib/figure-special.ts";
import { boxes } from "../src/lib/figure-more.ts";
import { figureMeasure, figureTable, readableSpec } from "../src/lib/figure-text.ts";
import { arrangeFront } from "../src/lib/front.ts";
import { sampleStories } from "../src/lib/sample-data.ts";
import { compileChart } from "../src/lib/vega-lite-server.ts";

const world = JSON.parse(readFileSync(new URL("../src/lib/world.json", import.meta.url), "utf8")) as Land[];
const cases = (JSON.parse(readFileSync(new URL("../../shared/figure-cases.json", import.meta.url), "utf8")) as { name: string; chart: Special; rows: Row[]; x_title: string; y_title: string }[]).filter((c) => /^(new|more): /.test(c.name));
const figureOf = (c: (typeof cases)[number]) => ({ id: 1, ...buildFigure(c.chart, c.rows, c.x_title, c.y_title) });

test("every new kind of figure is drawn at every size, without gaps or stray words", async () => {
  assert.deepEqual(cases.map((c) => c.chart).sort(), [...SPECIAL].sort());
  for (const c of cases) {
    const rows = ["map", "bubblemap"].includes(c.chart) ? world.slice(0, 40).map((l, i) => ({ x: l.names[0], y: i + 1 })) : c.rows;
    const figure = figureOf({ ...c, rows });
    for (const [width, tallest] of [[320, 190], [820, 340]]) {
      const height = Math.round(fitHeight(figure, tallest));
      const spec = { ...withLook(readableSpec(figure), figure, { width, height, title: "A story", world }), data: { values: figure.data } } as unknown as TopLevelSpec;
      const view = new vega.View(vega.parse(compileChart(spec, chartTheme("sans") as never)), { renderer: "none", logLevel: vega.Error });
      const svg = await view.toSVG();
      assert.match(svg, new RegExp(`width="${width}" height="${height}"`), c.name);
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/, c.name);
      assert.ok((svg.match(/<path/g) ?? []).length > 3, c.name);
    }
  }
});

test("new kinds pass the database's rule against instructions that calculate or load", () => {
  const banned = /"(url|href|expr|signal|transform|params|data|datasets|usermeta|\$schema|config|projection|test|calculate|labelExpr)"\s*:/i;
  for (const c of cases) assert.doesNotMatch(JSON.stringify(figureOf(c).chart_spec), banned, c.name);
});

test("new kinds can be edited again, and have a measure and a table", () => {
  for (const c of cases) {
    const figure = figureOf(c), form = toForm(figure);
    assert.equal(chartOf(figure), c.chart);
    assert.equal(figureMeasure(figure), c.y_title, c.name);
    assert.equal(figureTable(figure).rows.length, c.rows.length);
    assert.deepEqual(buildFigure(form.chart, parseRows(form.rows, form.chart), form.x_title, form.y_title), buildFigure(c.chart, c.rows, c.x_title, c.y_title), c.name);
  }
});

test("best fit picks the new kinds when the data asks for them", () => {
  const pick = (rows: string, unit = "Amount") => chartOf(buildFigure("auto", parseRows(rows, "auto"), "Name", unit));
  assert.equal(pick("0-19, 20, Men\n0-19, 19, Women\n20-39, 18, Men\n20-39, 18, Women\n40-59, 12, Men\n40-59, 13, Women\n60+, 6, Men\n60+, 8, Women"), "pyramid");
  assert.equal(pick(Array.from({ length: 365 }, (_, i) => `${new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)}, ${i % 9}`).join("\n")), "calendar");
  assert.equal(pick("A, 40\nB, 30\nC, 20\nD, 10", "Share (%)"), "waffle");
});

test("a treemap's boxes fill the space and are as large as their amounts", () => {
  const values = [50, 25, 12, 8, 5], found = boxes(values, 300, 200);
  found.forEach((b, i) => assert.ok(Math.abs(b.w * b.h - (values[i] / 100) * 60000) < 1, `${i}`));
  assert.ok(found.every((b) => b.x >= -0.01 && b.y >= -0.01 && b.x + b.w <= 300.01 && b.y + b.h <= 200.01));
});

test("data that doesn't suit a new kind is refused with a reason", () => {
  const two = parseRows("2024, 1\n2025, 2");
  // Two counts of people are few, but they make a figure.
  for (const chart of SPECIAL) if (chart !== "icons") assert.throws(() => buildFigure(chart, two, "Year", "Value"), /need/, chart);
  assert.throws(() => buildFigure("waterfall", parseRows("Start, 100\nUp, 30\nDown, -10\nEnd, 150"), "", ""), /add up/);
});

test("labels step aside, squares add up to 100 and map colours have round limits", () => {
  const out = spread([10, 11, 12, 90], 15, 0, 100);
  assert.ok(out[1] - out[0] >= 15 && out[2] - out[1] >= 15 && Math.max(...out) <= 100 && Math.min(...out) >= 0);
  assert.ok(Math.max(...spread([99, 99, 99], 15, 0, 100)) <= 100);
  for (const shares of [[52.4, 24.1, 13.5, 8.2, 1.8], [33.3, 33.3, 33.4], [99, 1]]) assert.equal(squares(shares).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(limits(Array.from({ length: 100 }, (_, i) => i + 0.123)), [20, 40, 60, 80]);
});

test("weeks are written as days, not as numbers", async () => {
  const rows = ["A", "B", "C"].flatMap((series, i) => ["2026-11-03", "2026-11-10", "2026-11-17"].map((x, j) => ({ x, y: i * j + i + 1, series })));
  const spec = JSON.stringify(withLook({}, { ...buildFigure("rank", rows, "Week to", "Won (%)") }, { width: 360, height: 200 }));
  assert.match(spec, /"text":"3 Nov"/);
  assert.doesNotMatch(spec, /"text":"2026-11/);
});

test("countries are found by the names our sources use", () => {
  const names = new Set(world.flatMap((l) => l.names.map((n) => n.toLowerCase())));
  for (const n of ["Bangladesh", "United States", "DR Congo", "Democratic Republic of Congo", "South Korea", "Korea, Rep.", "Vietnam", "Türkiye", "Turkey", "Cote d'Ivoire", "Singapore", "Hong Kong"]) assert.ok(names.has(n.toLowerCase()), n);
});

test("the newest creative story leads the front page", () => {
  const now = Date.now(), base = sampleStories[0];
  const story = (id: number, topic: string, hours: number, score = 0) => ({ ...base, id, topic, score, published_at: new Date(now - hours * 3600_000).toISOString() });
  const stories = [story(1, "World", 1, 9), story(2, "Creative", 50), story(3, "Creative", 20), story(4, "Economy", 2)];
  assert.equal(arrangeFront(stories).lead?.id, 3);
  assert.equal(arrangeFront(stories, 3).lead?.id, 2);
  assert.equal(arrangeFront([stories[0], stories[3]]).lead?.id, 1);
});
