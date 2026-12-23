import assert from "node:assert/strict";
import { test } from "node:test";
import { newsTime } from "../src/lib/dates.ts";
import { legendColumns } from "../src/lib/chart-theme.ts";
import { buildFigure, chartOf, parseRows, reportedNumbers, relevantText, toForm, unsupportedClaims } from "../src/lib/figure.ts";
import { figureMeasure, figureTable, readableSpec, withoutMeasureTitle } from "../src/lib/figure-text.ts";
import { arrangeFront } from "../src/lib/front.ts";
import { columnBlocks, readingTime } from "../src/lib/column-text.ts";
import { compactSvg, figureImages, parseFrame, pictureVersion, visibleOnly } from "../src/lib/figure-image.ts";
import { safeNext } from "../src/lib/link.ts";
import { namedRow, SOFT, STRONG, withLook } from "../src/lib/figure-look.ts";
import { textWidth } from "../src/lib/text-width.ts";
import { isReaderPage, visitSource } from "../src/lib/visit.ts";
import type { Story } from "../src/lib/types.ts";

const story = (id: number, hoursAgo: number, score = 0, topic = "World") =>
  ({ id, score, topic, published_at: new Date(Date.UTC(2026, 0, 10) - hoursAgo * 3600_000).toISOString() }) as Story;

test("the lead is the best-voted recent story, and no story appears twice", () => {
  const stories = [story(1, 0), story(2, 5, 3), story(3, 200, 99), ...Array.from({ length: 20 }, (_, i) => story(10 + i, 20 + i, 0, i % 2 ? "Health" : "Sport")), story(40, 190, 0, "Economy")];
  const f = arrangeFront(stories);
  assert.equal(f.lead?.id, 2, "id 3 has more votes but is old");
  const ids = [f.lead!, ...f.beside, ...f.second, ...f.latest, ...f.sections.flatMap((s) => s.items), ...f.more].map((s) => s.id);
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

test("figures drop axis titles that repeat their labels, and write dates out", () => {
  const drawn = (rows: string, x: string, chart: "bar" | "line" | "column" = "bar") => {
    const f = { id: 1, ...buildFigure(chart, parseRows(rows, chart), x, "Amount (USD)") };
    return (readableSpec(f).encoding as Record<string, { title: string | null; axis?: { labelExpr?: string; title?: null } }>)[chart === "bar" ? "y" : "x"];
  };
  assert.deepEqual([drawn("Spain, 1\nItaly, 2", "Country").axis!.title, drawn("Spain, 1\nItaly, 2", "Country").title], [null, "Country"], "off the axis, still in the hover box");
  assert.equal(drawn("Early 1990s, 1\n2025, 2", "Year").axis!.title, null);
  assert.equal(drawn("18–24, 1\n25–34, 2", "Age group").axis, undefined, "bare numbers keep theirs");
  assert.equal(drawn("2021, 1\n2022, 2", "Year", "line").axis!.title, null);
  assert.match(drawn("2024-11, 1\n2024-12, 2", "Month", "line").axis!.labelExpr!, /%b %Y/);
  assert.match(drawn("2024-11-05, 1\n2024-12-06, 2", "Day", "column").axis!.labelExpr!, /%-d %b/);
  const marks = (years: number) => (readableSpec({ ...buildFigure("line", Array.from({ length: years }, (_, i) => ({ x: String(1970 + i), y: i })), "Year", "Degrees") }).mark as { point: unknown }).point;
  assert.deepEqual([marks(10), marks(50)], [true, { opacity: 0, size: 250 }], "no dots on long lines");
  assert.ok(Math.abs(textWidth("Nueva Palestina, Mexico", 12) - 135) < 8 && textWidth("é", 10) === textWidth("e", 10));
  assert.equal(drawn("2024-Q1, 1\n2024-Q2, 2", "Quarter", "column").axis!.labelExpr, undefined);
});

test("the row a headline is about is found by name", () => {
  const animals = ["Mosquitoes", "Human beings (homicide)", "Snakes", "Dogs"];
  assert.equal(namedRow("Mosquitoes kill 760,000 people a year, ahead of snakes", animals), "Mosquitoes", "the first one named");
  assert.equal(namedRow("A snake bite kills more often than thought", animals), "Snakes");
  assert.equal(namedRow("Human beings come second", animals), "Human beings (homicide)");
  assert.equal(namedRow("Hotdogs are popular", animals), null, "only whole words");
  assert.equal(namedRow("Papua New Guinea leads", ["Guinea", "Papua New Guinea", "Fiji"]), "Papua New Guinea");
  assert.equal(namedRow("Goals rise in 2026", ["2018", "2022", "2026"]), "2026");
  assert.equal(namedRow("Spain beats Italy", ["Spain", "Italy"]), null, "nothing to pick from between two");
  assert.equal(namedRow("C++ (and more) wins", ["C++", "Rust", "Go"]), "C++", "signs in a name are harmless");
});

test("bars print their values, leave room for them and pick out the headline's row", () => {
  type Layer = { mark: { type: string }; encoding: Record<string, { axis?: unknown; scale?: { domain: number[] }; value?: string; condition?: { value: string } }> };
  const draw = (chart: "bar" | "column" | "line" | "log" | "dumbbell", rows: string, title = "", width = 360) => {
    const f = { id: 1, ...buildFigure(chart, parseRows(rows, chart), "Name", "Amount") };
    const stored = JSON.stringify(f), look = withLook(readableSpec(f), f, { width, title }) as { layer?: Layer[] };
    assert.equal(JSON.stringify(f), stored, "the stored figure is not changed");
    return look;
  };
  const bars = draw("bar", "Spain, 40\nItaly, 30\nPeru, -12", "Italy catches up").layer!;
  assert.deepEqual(bars.map((l) => l.mark.type), ["bar", "rule", "text"]);
  assert.equal(bars[0].encoding.x.axis, null, "no axis to read from");
  assert.ok(bars[0].encoding.x.scale!.domain[0] < -12 && bars[0].encoding.x.scale!.domain[1] > 40, "room for both ends");
  assert.deepEqual([bars[0].encoding.color.condition!.value, bars[0].encoding.color.value], [STRONG, SOFT]);
  assert.equal(draw("bar", "Spain, 40\nItaly, 30\nPeru, 12", "Prices rise").layer![0].encoding.color, undefined, "one colour when no row is named");
  assert.equal(draw("bar", Array.from({ length: 16 }, (_, i) => `Place ${i}, ${i + 1}`).join("\n")).layer, undefined, "too many bars keep the axis");
  assert.equal(draw("column", "2021, 1000000\n2022, 2000000\n2023, 3000000", "", 120).layer, undefined, "values that don't fit keep the axis");
  assert.deepEqual(draw("column", "2021, 10\n2022, 20\n2023, 30").layer!.map((l) => l.mark.type), ["bar", "text"]);
  assert.deepEqual(draw("line", "2020, 1\n2021, 2\n2022, 3\n2023, 2").layer!.map((l) => l.mark.type), ["line", "text", "point", "text"], "the newest value is marked");
  assert.ok(draw("log", "Mosquito, 760000\nSnake, 100\nLion, 22").layer![0]);
  assert.equal(draw("dumbbell", "A, 1, 2020\nA, 3, 2025\nB, 2, 2020\nB, 5, 2025").layer!.length, 3);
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
    ["area", "2021, 4, A\n2022, 5, A\n2021, 2, B\n2022, 3, B"], ["column", "2021, 4\n2022, 5"], ["stacked", "X, 4, A\nX, 5, B"],
    ["dumbbell", "X, 4, 2020\nX, 5, 2025\nY, 1, 2020\nY, 2, 2025"], ["heatmap", "X, 4, A\nX, 5, B"], ["scatter", "P, 1, 2\nQ, 3, 4, North"],
    ["histogram", Array.from({ length: 11 }, (_, n) => `T${n}, ${n}`).join("\n")], ["timeline", "One, 2024, 2025-02\nTwo, 2025-01-05, 2025-01-09, Late"],
    ["log", "X, 4\nY, 90000"],
  ] as const;
  for (const [chart, rows] of cases) {
    const figure = buildFigure(chart, parseRows(rows, chart), "Label", "Amount (USD)");
    const form = toForm(figure);
    assert.deepEqual([form.chart, form.rows], [chart, rows]);
    assert.deepEqual(buildFigure(form.chart, parseRows(form.rows, form.chart), form.x_title, form.y_title), figure);
  }
});

test("long pages are cut down to the parts with the figure's numbers", () => {
  const filler = "word ".repeat(8_000);
  const text = `Start. ${filler} Exports were 1,234 tonnes. ${filler} Imports were 98.7 tonnes. ${filler} The end 555.`;
  const cut = relevantText(text, [1234, -98.7]);
  assert.ok(cut.length < 12_100);
  for (const want of ["Start.", "Exports were 1,234 tonnes", "Imports were 98.7 tonnes"]) assert.ok(cut.includes(want), want);
  assert.ok(!cut.includes("The end"));
  assert.ok(relevantText("5 ".repeat(20_000), [5]).length < 12_100, "a number on every line stays within the limit");
  assert.equal(relevantText("short 5", [5]), "short 5");
});

test("signing in never leads to another site", () => {
  for (const ok of ["/", "/story/12", "/by/rina?show=columns&page=2", "/login?next=//x"]) assert.equal(safeNext(ok), ok);
  for (const bad of ["/\t/evil.example", "/\n/evil.example", "/\r/evil.example", "//evil.example", "/\\evil.example", "/a\\b", "https://evil.example", "javascript:alert(1)", "", null, undefined, ["/x"]]) {
    assert.equal(safeNext(bad, "/account"), "/account", JSON.stringify(bad));
  }
});

test("a corrected figure gets a new address, so nobody sees the old picture", () => {
  const date = "2026-12-20T09:00:00Z";
  assert.equal(pictureVersion({ published_at: date }), pictureVersion({ published_at: date, revision: 1 }));
  assert.notEqual(pictureVersion({ published_at: date }), pictureVersion({ published_at: date, revision: 2 }));
  assert.notEqual(pictureVersion({ published_at: date }), pictureVersion({ published_at: "2026-12-21T09:00:00Z" }));
});

test("a drawing leaves out what nobody can see", () => {
  const seen = '<text fill="#000" opacity="1">Dec 2024</text><path d="M0,0" fill-opacity="0" stroke="#000"/>';
  assert.equal(visibleOnly(`${seen}<text fill="#000" opacity="0">Jan 2025</text><path d="M1,1" opacity="0"/>`), seen);
});

test("drawing charts on the server leaves JavaScript's own Set alone", async () => {
  const { compileChart } = await import("../src/lib/vega-lite-server.ts");
  assert.ok(!("toJSON" in Set.prototype), "after loading");
  const rows = parseRows("2021, 4, A\n2022, 5, A\n2021, 2, B\n2022, 3, B");
  const f = buildFigure("line", rows, "Year", "Amount");
  const spec = compileChart({ ...f.chart_spec, data: { values: f.data } } as never, {});
  assert.ok(spec.marks?.length);
  assert.ok(!("toJSON" in Set.prototype), "after drawing");
  assert.throws(() => compileChart({ mark: "nonsense" } as never, {}));
  assert.ok(!("toJSON" in Set.prototype), "after a failure");
});

test("best fit reads the shape of pasted data", () => {
  const pick = (rows: string, unit = "Amount") => chartOf(buildFigure("auto", parseRows(rows, "auto"), "Label", unit));
  assert.equal(pick("Bridge, 2020, 2022\nTunnel, 2021-03, 2024-10"), "timeline");
  assert.equal(pick("Peru, 7.1, 76.5\nKenya, 2.0, 66.7"), "scatter");
  assert.equal(pick("Italy, 3, 2020\nItaly, 5, 2025\nSpain, 4, 2020\nSpain, 5, 2025\nMalta, 1, 2020\nMalta, 2, 2025"), "dumbbell");
  assert.equal(pick("Yes, 60\nNo, 40", "Answers (%)"), "pie");
  assert.throws(() => parseRows("Bridge, 2022, 2020\nTunnel, 2021, 2024", "timeline"), /ends before/);
  assert.throws(() => pick("A, 1\nA, 2"), /twice/);
});

test("dates and both scatter numbers must be in the source", () => {
  const span = buildFigure("timeline", parseRows("One, 2024-05-03, 2025\nTwo, 2023, 2024", "timeline"), "", "");
  assert.deepEqual(reportedNumbers(span.data), [2024, 3, 2025, 2023, 2024]);
  assert.deepEqual(reportedNumbers(buildFigure("scatter", parseRows("P, 1, 2\nQ, 3, 4", "scatter"), "a", "b").data), [1, 2, 3, 4]);
});

test("legends use fewer columns when names are long", () => {
  const data = (names: string[]) => names.map((series) => ({ x: "2020", y: 1, series }));
  assert.equal(legendColumns(data(["2025", "2026"]), 400), 4);
  assert.equal(legendColumns(data(["Europe & Central Asia", "Latin America & Caribbean"]), 320), 1);
  assert.equal(legendColumns(data(["Europe & Central Asia", "Latin America & Caribbean"]), 407), 2);
});

test("visits are sorted by where they came from", () => {
  const from = (r: string) => visitSource(r, "pie-book.vercel.app");
  assert.deepEqual(["", "https://www.google.com/", "https://t.co/abc", "https://l.facebook.com/x", "https://pie-book.vercel.app/latest", "https://blog.example/", "android-app://com.google.android.googlequicksearchbox/", "nonsense"].map(from),
    ["direct", "search", "social", "social", "inside", "other", "search", "other"]);
  assert.equal(from("https://notgoogle.example/"), "other");
  assert.deepEqual(["/", "/story/1", "/admin", "/account/password", "/writers"].map(isReaderPage), [true, true, false, false, true]);
});

test("a column's plain text becomes paragraphs, subheadings and lists", () => {
  assert.deepEqual(columnBlocks("One\nstill one\r\n\r\n## Two\n- a\n- b\nThree <b>[x](http://evil.example)</b>"), [
    { type: "paragraph", lines: ["One", "still one"] }, { type: "heading", lines: ["Two"] }, { type: "list", lines: ["a", "b"] },
    { type: "paragraph", lines: ["Three <b>[x](http://evil.example)</b>"] },
  ]);
  assert.equal(readingTime("word ".repeat(700)), 3);
});

test("only known picture sizes are drawn, and addresses change with the story", () => {
  assert.deepEqual(parseFrame("card-0.svg"), { width: 320, height: 190 });
  for (const f of ["card-3.svg", "huge-0.svg", "toString-0.svg", "card-0.png", "../card-0.svg"]) assert.equal(parseFrame(f), null, f);
  const figure = { id: 1, ...buildFigure("bar", parseRows("A, 1\nB, 2", "bar"), "Name", "Amount") };
  const [first] = figureImages("12", figure, "card", pictureVersion({ published_at: "2026-12-20T09:00:00Z" }));
  assert.match(first.src, /^\/figure\/12\/card-0\.svg\?v=/);
  assert.ok(first.height <= 200);
  assert.notEqual(first.src, figureImages("12", figure, "card", pictureVersion({ published_at: "2026-12-21T09:00:00Z" }))[0].src);
  assert.equal(compactSvg('<g>\n  <path d="M 1.23456 -0.001 L 20 3.5"/>\n</g>'), '<g><path d="M 1.23 0 L 20 3.5"/></g>');
});
