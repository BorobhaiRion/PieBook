import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as vega from "vega";
import type { TopLevelSpec } from "vega-lite";
import { chartTheme, fitHeight } from "../src/lib/chart-theme.ts";
import { buildFigure, chartOf, parseRows, SPECIAL, toForm, type Row, type Special } from "../src/lib/figure.ts";
import { withLook } from "../src/lib/figure-look.ts";
import { limits, spread, squares, type Land } from "../src/lib/figure-special.ts";
import { figureMeasure, figureTable, readableSpec } from "../src/lib/figure-text.ts";
import { arrangeFront } from "../src/lib/front.ts";
import { sampleStories } from "../src/lib/sample-data.ts";
import { compileChart } from "../src/lib/vega-lite-server.ts";

const world = JSON.parse(readFileSync(new URL("../src/lib/world.json", import.meta.url), "utf8")) as Land[];
const cases = (JSON.parse(readFileSync(new URL("../../shared/figure-cases.json", import.meta.url), "utf8")) as { name: string; chart: Special; rows: Row[]; x_title: string; y_title: string }[]).filter((c) => c.name.startsWith("new: "));
const figureOf = (c: (typeof cases)[number]) => ({ id: 1, ...buildFigure(c.chart, c.rows, c.x_title, c.y_title) });

test("every new kind of figure is drawn at every size, without gaps or stray words", async () => {
  assert.deepEqual(cases.map((c) => c.chart).sort(), [...SPECIAL].sort());
  for (const c of cases) {
    const rows = c.chart === "map" ? world.slice(0, 40).map((l, i) => ({ x: l.names[0], y: i })) : c.rows;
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

test("data that doesn't suit a new kind is refused with a reason", () => {
  const two = parseRows("2024, 1\n2025, 2");
  for (const chart of SPECIAL) assert.throws(() => buildFigure(chart, two, "Year", "Value"), /need/, chart);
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
