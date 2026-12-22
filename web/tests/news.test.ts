import assert from "node:assert/strict";
import { test } from "node:test";
import { newsTime } from "../src/lib/dates.ts";
import { buildFigure, parseRows, toForm, unsupportedClaims } from "../src/lib/figure.ts";
import { figureMeasure, figureTable, withoutMeasureTitle } from "../src/lib/figure-text.ts";
import { arrangeFront } from "../src/lib/front.ts";
import type { Story } from "../src/lib/types.ts";

const story = (id: number, hoursAgo: number, score = 0, topic = "World") =>
  ({ id, score, topic, published_at: new Date(Date.UTC(2026, 0, 10) - hoursAgo * 3600_000).toISOString() }) as Story;

test("the lead is the best-voted recent story, and no story appears twice", () => {
  const stories = [story(1, 0), story(2, 5, 3), story(3, 200, 99), ...Array.from({ length: 20 }, (_, i) => story(10 + i, 20 + i, 0, i % 2 ? "Health" : "Sport")), story(40, 190, 0, "Economy")];
  const f = arrangeFront(stories);
  assert.equal(f.lead?.id, 2, "id 3 has more votes but is old");
  const ids = [f.lead!, ...f.second, ...f.latest, ...f.sections.flatMap((s) => s.items), ...f.more].map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([f.sections.length, f.more.map((s) => s.id)], [2, [40, 3]], "thin topics share the last row");
  assert.equal(arrangeFront([story(1, 0), story(2, 1)]).lead?.id, 1, "newest wins without votes");
  assert.equal(arrangeFront([]).lead, null);
});

test("news times", () => {
  const now = Date.UTC(2026, 0, 10, 12);
  const at = (ms: number) => newsTime(new Date(now - ms).toISOString(), now);
  assert.deepEqual([at(5_000), at(60_000), at(3 * 3600_000), at(50 * 3600_000)], ["Just now", "1 minute ago", "3 hours ago", "8 January 2026"]);
});

test("a figure's measure and table", () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({ x: String(2018 + i), y: 1000 + i }));
  const f = { id: 1, ...buildFigure("forecast", rows, "Year", "Exports (USD)") };
  assert.equal(figureMeasure(f), "Exports (USD)");
  const t = figureTable(f);
  assert.deepEqual(t.columns, ["Year", "Exports (USD)", "Kind", "Low estimate", "High estimate"]);
  assert.equal(t.rows.length, 8, "6 reported and 2 projected, without the joining point");
  assert.equal(t.rows[0][1], "1,000");
  const before = JSON.stringify(f.chart_spec);
  assert.match(JSON.stringify(withoutMeasureTitle(f.chart_spec)), /"axis":\{"title":null\}/);
  assert.equal(JSON.stringify(f.chart_spec), before, "the stored figure is not changed");
});

test("numbers in the headline need support", () => {
  const data = [{ x: "2021", y: 40 }, { x: "2022", y: 52.5 }];
  assert.deepEqual(unsupportedClaims("From 40 in 2021 to 52.5", data, "nothing"), []);
  assert.deepEqual(unsupportedClaims("Up 31% since 2021", data, "nothing"), [31]);
  assert.deepEqual(unsupportedClaims("Up 31% since 2021", data, "a 31 percent rise"), []);
});

test("a finished figure can be edited again without losing anything", () => {
  const cases = [
    ["line", "2021, 40\n2022, 52.5"], ["bar", "Dhaka, Bangladesh; 5; Men\nDhaka, Bangladesh; 6; Women"], ["pie", "A, 1\nB, 2"],
    ["forecast", "2016, 1\n2017, 2\n2018, 4\n2019, 5\n2020, 7\n2021, 8"],
  ] as const;
  for (const [chart, rows] of cases) {
    const figure = buildFigure(chart, parseRows(rows), "Label", "Amount (USD)");
    const form = toForm(figure);
    assert.deepEqual(form, { chart, rows, x_title: "Label", y_title: "Amount (USD)" });
    assert.deepEqual(buildFigure(form.chart, parseRows(form.rows), form.x_title, form.y_title), figure);
  }
});
