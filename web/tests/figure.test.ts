import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { buildFigure, forecast, missingNumbers, nextLabels, parseRows, type ChartType, type Row } from "../src/lib/figure.ts";

const file = new URL("../../shared/figure-cases.json", import.meta.url);
type Case = { name: string; chart: ChartType; rows: Row[]; x_title: string; y_title: string; expected?: unknown };

test("matches the shared fixtures (also checked by the Python worker)", () => {
  const cases: Case[] = JSON.parse(readFileSync(file, "utf8"));
  for (const c of cases) {
    const built = JSON.parse(JSON.stringify(buildFigure(c.chart, c.rows, c.x_title, c.y_title)));
    if (process.env.UPDATE_FIXTURES) c.expected = built;
    else assert.deepEqual(built, c.expected, c.name);
  }
  if (process.env.UPDATE_FIXTURES) writeFileSync(file, JSON.stringify(cases, null, 1) + "\n");
});

test("parses pasted data", () => {
  assert.deepEqual(parseRows("Year,Value\n2021, 40\n2022\t52.5%\n"), [{ x: "2021", y: 40 }, { x: "2022", y: 52.5 }]);
  assert.deepEqual(parseRows("A;1;North\nA;2;South"), [{ x: "A", y: 1, series: "North" }, { x: "A", y: 2, series: "South" }]);
  assert.throws(() => parseRows("2021, 40\n2022, lots"), /Line 2/);
  assert.throws(() => parseRows("2021, 1,200,000\n2022, 5"), /too many columns/);
  assert.throws(() => parseRows("only, 1"), /at least 2/);
});

test("forecast matches a hand-checked regression", () => {
  // mean 3.5, slope 15.5 / 17.5, so the next point is 3.5 + 3.5 * 0.885714 = 6.6
  const [next] = forecast([1, 3, 2, 5, 4, 6]);
  assert.ok(Math.abs(next.y - 6.6) < 0.001, String(next.y));
  const perfect = forecast([1, 2, 3, 4, 5, 6]);
  assert.deepEqual(perfect, [{ y: 7, lo: 7, hi: 7 }, { y: 8, lo: 8, hi: 8 }]);
  assert.throws(() => forecast([1, 2, 3]), /at least 6/);
});

test("forecast labels continue years and months, and refuse gaps", () => {
  assert.deepEqual(nextLabels(["2024-10", "2024-11"], 3), ["2024-12", "2025-01", "2025-02"]);
  assert.deepEqual(nextLabels(["2020", "2022"], 2), ["2024", "2026"]);
  assert.throws(() => nextLabels(["2020", "2021", "2023"], 1), /gaps/);
  assert.throws(() => nextLabels(["Jan", "Feb"], 1));
});

test("spots numbers that are not in the source", () => {
  assert.deepEqual(missingNumbers([1200, -3.5, 7], "It fell 3.5% to 1,200 units."), [7]);
});
