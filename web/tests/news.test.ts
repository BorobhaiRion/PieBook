import assert from "node:assert/strict";
import { test } from "node:test";
import { newsTime } from "../src/lib/dates.ts";
import { legendColumns } from "../src/lib/chart-theme.ts";
import { buildFigure, chartOf, parseRows, reportedNumbers, relevantText, toForm, unsupportedClaims } from "../src/lib/figure.ts";
import { figureMeasure, figureTable, readableSpec, withoutMeasureTitle } from "../src/lib/figure-text.ts";
import { arrangeFront, fillUp, numbersFrom } from "../src/lib/front.ts";
import { keyNumber, numberContext } from "../src/lib/key-number.ts";
import { makeQuiz } from "../src/lib/quiz.ts";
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
  const ids = [f.lead!, ...f.beside, ...f.second, ...f.latest, ...f.popular.map((p) => p.story), ...f.sections.flatMap((s) => s.items)].map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(f.sections.map((s) => [s.topic, s.items.length]), [["World", 1], ["Economy", 1], ["Health", 4], ["Sport", 4]], "every section with something left, in the menu's order");
  assert.equal(arrangeFront([story(1, 0), story(2, 1)]).lead?.id, 1, "newest wins without votes");
  assert.equal(arrangeFront([]).lead, null);
});

test("Digs arrive together, so they keep to their own section and never push out the news", () => {
  const f = arrangeFront([...[1, 2, 3, 4, 5].map((id) => story(id, 0, id === 1 ? 5 : 0, "Digs")), ...Array.from({ length: 16 }, (_, i) => story(10 + i, 5 + i, 0, i % 2 ? "Health" : "World"))]);
  assert.ok([f.lead!, ...f.beside, ...f.second, ...f.latest].every((s) => s.topic !== "Digs"));
  assert.deepEqual([f.sections[0].topic, f.sections[0].items.length], ["Digs", 4]);
  assert.equal(arrangeFront([story(1, 0, 0, "Digs")]).lead?.id, 1, "better than an empty page");
});

const chartStory = (id: number, title: string, chart: "bar" | "line" | "column", rows: string, more: Partial<Story> = {}, unit = "Amount") =>
  ({ ...story(id, 0), title, summary: "", figure: { id, ...buildFigure(chart, parseRows(rows, chart), "Name", unit) }, ...more }) as Story;
const MANY = "A, 9\nB, 8\nC, 7\nD, 5\nE, 3\nF, 1";

test("the richest fresh figure leads, never two bars, and the cards beside it are from other sections", () => {
  const two = chartStory(1, "Two", "bar", "A, 48\nB, 7", { score: 2, topic: "Society" });
  const rich = chartStory(2, "Rich", "bar", MANY, { topic: "World", published_at: story(2, 5).published_at });
  const same = chartStory(3, "Same section", "bar", MANY, { topic: "World", published_at: story(3, 6).published_at });
  const other = chartStory(4, "Other", "bar", MANY, { topic: "Health", published_at: story(4, 7).published_at });
  const f = arrangeFront([two, rich, same, other]);
  assert.equal(f.lead?.id, 2);
  assert.deepEqual(f.beside.map((s) => s.id), [4, 1]);
  assert.equal(arrangeFront([{ ...two, score: 3 }, rich]).lead?.id, 1, "readers can still choose it");
  assert.equal(arrangeFront([rich, chartStory(5, "Match", "bar", MANY, { topic: "Sport" })]).lead?.id, 2, "a match only leads when nothing else can");
  const liked = Array.from({ length: 12 }, (_, i) => story(10 + i, i, i > 8 ? 1 : 0));
  assert.deepEqual(arrangeFront(liked).popular.map((p) => p.story.id), [19, 20, 21]);
  const best = arrangeFront([rich, { ...other, score: 2 }, { ...same, score: 1 }, { ...two, score: 1 }]);
  assert.deepEqual(best.popular.map((p) => [p.rank, p.story.id]), [[1, 4], [2, 1], [3, 3]], "the most upvoted comes first, even when a card could have shown it");
  const led = arrangeFront([{ ...rich, score: 5 }, { ...other, score: 2 }, { ...same, score: 1 }, { ...two, score: 1 }]);
  assert.deepEqual([led.lead?.id, led.popular.map((p) => p.rank)], [2, [2, 3, 4]], "the lead is number 1, so the list starts at 2");
});

test("thin days are filled with the newest stories that have ended", () => {
  const now = Date.UTC(2026, 0, 10), ended = [story(1, 24 * 8), story(2, 24 * 12), story(3, 24 * 40)];
  const ids = (live: Story[], old = ended) => fillUp(live, old, now).map((s) => s.id);
  assert.deepEqual(ids([story(9, 1)]), [1, 2], "from this month only");
  assert.deepEqual(ids([story(1, 1)]), [2], "not twice");
  assert.deepEqual(ids(Array.from({ length: 9 }, (_, i) => story(20 + i, 1))), [], "a full day needs none");
  const numbers = (hours: number[]) => numbersFrom(hours.map((h, i) => story(i + 1, h)), 1, () => true, now);
  assert.deepEqual([numbers([1, 2, 3, 4, 90]).title, numbers([1, 2, 3, 4, 90]).stories.length], ["Today in numbers", 4]);
  assert.deepEqual([numbers([1, 2, 3, 90]).title, numbers([1, 2, 3, 90]).stories.length], ["The week in numbers", 4], "the lead doesn't count, so today has two");
  assert.deepEqual(ids([], [story(3, 24 * 40)]), [3], "old ones are better than an empty page");
});

test("only one of the Digs is among the day's numbers", () => {
  const now = Date.UTC(2026, 0, 10), list = [story(1, 1), ...[2, 3, 4].map((id) => story(id, 2, 0, "Digs")), story(5, 3), story(6, 4)];
  assert.deepEqual(numbersFrom(list, 1, () => true, now).stories.map((s) => s.id), [1, 2, 5, 6]);
  const loud = keyNumber(chartStory(1, "704 complaints about loud music in four weeks: New York's loudest hour starts on Sunday at 12 am", "bar", "12 am, 704\n5 am, 12\n9 pm, 300"));
  assert.equal(loud?.text, "704", "not the hour");
});

test("a headline's number is shown large only when the figure has it", () => {
  const told = (title: string, chart: "bar" | "line" | "column", rows: string, unit = "Amount") => {
    const s = chartStory(1, title, chart, rows, {}, unit), n = keyNumber(s);
    return n && [n.text, n.label, numberContext(s)];
  };
  const places = "Ukraine, 5.19\nSyria, 5.01\nSudan, 2.93", months = "2026-08, 3\n2026-09, 3.2\n2026-10, 4\n2026-11, 3.7";
  assert.deepEqual(told("More refugees come from Ukraine than from any other country: 5.19 million in mid-2026", "bar", places), ["5.19 million", "More refugees come from Ukraine than from any other country", "just ahead of Syria, 5.01"]);
  assert.deepEqual(told("EU inflation falls to 3.7% in November 2026", "line", months), ["3.7%", "EU inflation falls to 3.7% in November 2026", "down from 4, in October 2026"]);
  assert.deepEqual(told("Ukraine had the most deaths in November 2026, at 4,696", "bar", "Ukraine, 4696\nYemen, 865\nPakistan, 665"), ["4,696", "Ukraine had the most deaths in November 2026", "5.4 times the next highest: Yemen, 865"]);
  assert.deepEqual(told("48% of Americans strongly oppose AI data centers", "bar", "Oppose, 48\nSupport, 7")?.slice(0, 2), ["48%", "Of Americans strongly oppose AI data centers"]);
  assert.equal(told("Deaths were 3.0% above normal in 2026", "bar", "A, 3\nB, 2\nC, 1")![1], "Deaths were 3.0% above normal in 2026", "the whole headline, where it needs its number");
  assert.equal(told("Storm brings a 21.19\u2011metre wave", "bar", "A, 156\nB, 121.7"), null, "not in the figure");
  assert.equal(told("India win by 9 wickets", "line", "1, 4\n2, 9\n3, 15\n4, 20"), null, "a chance match in the middle of a line");
  assert.equal(told("Prices rise in 2026", "line", "2024, 1\n2025, 2\n2026, 2026\n2027, 9"), null, "a year is no amount");
  for (const title of ["Donations jump to 3", "Prices fall by 3", "Index slips with 3", "Unemployment holds at 3"]) assert.equal(told(title, "bar", "A, 3\nB, 2\nC, 1")![1], title, "to, by, with and at change what the number means");
  assert.equal(told("Strongest earthquake of November 2026: magnitude 7.4 near Attu", "bar", "Attu, 7.4\nPeru, 6.8\nFiji, 6")![1], "Strongest earthquake of November 2026");
  assert.equal(told("G7 donations jump to $11\u202fmillion", "column", "Before, 2.1\nNow, 11")![0], "$11 million");
});

test("the game asks fair questions with answers from the figures", () => {
  const months = Array.from({ length: 14 }, (_, i) => `${i < 12 ? 2025 : 2026}-${String((i % 12) + 1).padStart(2, "0")}, ${i * 2}`).join("\n");
  const trend = chartStory(1, "EU inflation rises to 26% in February 2026", "line", months, { topic: "Economy" }, "Inflation (% per year)");
  const ranks = chartStory(2, "A leads in exports, at 9", "bar", MANY, { topic: "Economy" }, "Exports (tonnes)");
  const quiz = makeQuiz([trend, ranks], "2026-12-23");
  assert.equal(quiz.length, 5);
  assert.deepEqual(new Set(quiz.map((q) => q.story)), new Set([1, 2]), "takes turns");
  for (const q of quiz) {
    assert.notEqual(q.choices[0].value, q.choices[1].value);
    assert.ok(!q.choices.some((c) => c.label === "February 2026" || c.label === "A"), "the headline's own answer is left out");
    for (const c of q.choices) if (q.story === 1) assert.match(c.label, /^[A-Z][a-z]+ 202[56]$/);
  }
  assert.equal(quiz.find((q) => q.story === 1)!.subject, "EU inflation (% per year)");
  assert.deepEqual(makeQuiz([trend, ranks], "2026-12-23"), quiz, "the same all day");
  assert.notDeepEqual(makeQuiz([trend, ranks], "2026-12-24"), quiz);
  for (const bad of [{ topic: "War & conflict" }, { topic: "Health" }, { topic: "World" }, { summary: "People killed in floods" }, { title: "Refugees rises to 26% in 2026" }]) assert.deepEqual(makeQuiz([{ ...trend, ...bad } as Story], "x"), [], JSON.stringify(bad));
  assert.deepEqual(makeQuiz([chartStory(3, "All alike", "bar", "A, 5\nB, 5\nC, 5\nD, 5", { topic: "Economy" })], "x"), [], "ties");
  assert.deepEqual(makeQuiz([], "x"), []);
});

test("news times", () => {
  const now = Date.UTC(2026, 0, 10, 12);
  const at = (ms: number) => newsTime(new Date(now - ms).toISOString(), now);
  assert.deepEqual([at(5_000), at(60_000), at(3 * 3600_000), at(50 * 3600_000)], ["Just now", "1 minute ago", "3 hours ago", "2 days ago"]);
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
  const pair = draw("bar", "Oppose, 48\nSupport, 7").layer!;
  assert.deepEqual(pair.map((l) => l.mark.type), ["bar", "text", "text"], "two amounts are written out large");
  assert.equal(draw("line", "2017, 1\n2018, 9\n2019, 3\n2020, 1\n2021, 2\n2022, 3\n2023, 2\n2024, 2\n2025, 1").layer!.length, 7, "with the highest point, when it isn't near the end");
  assert.equal(draw("line", "2017, 1\n2018, 1\n2019, 3\n2020, 1\n2021, 2\n2022, 3\n2023, 2\n2024, 9\n2025, 1").layer!.length, 4);
  const race = (years: number) => draw("line", ["Peru", "Chile", "Fiji"].flatMap((c, i) => Array.from({ length: years }, (_, y) => `${1980 + y}, ${y + i * 9}, ${c}`)).join("\n"), "Chile pulls ahead");
  const long = race(30).layer!;
  assert.deepEqual([long.map((l) => l.mark.type), (long[0].mark as { point?: unknown }).point, (long[1].mark as { opacity?: number }).opacity, long[1].encoding], [["line", "point"], false, 0, undefined], "the pointer's dots stay unseen");
  assert.equal(race(10).layer, undefined, "short lines keep their small dots");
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

test("dots with names on several sides are drawn without empty names", () => {
  const spec = { encoding: { x: { field: "x", type: "quantitative", title: "Income ($)", scale: { type: "log" } }, y: { field: "y", type: "quantitative", title: "Life (years)" } },
    layer: [{ mark: { type: "point" } }, { mark: { type: "text" }, encoding: { text: { field: "tag_r", type: "nominal" } } }] };
  const data = [{ label: "A", x: 1, y: 2 }, { label: "B", x: 100, y: 3, tag_r: "B" }];
  const drawn = readableSpec({ chart_spec: spec, data }) as { layer: { transform?: { filter: string }[] }[] };
  assert.equal(drawn.layer[1].transform?.[0].filter, "isValid(datum.tag_r)");
  assert.equal(drawn.layer[0].transform, undefined);
  assert.equal(chartOf({ kind: "comparison", chart_spec: spec }), "scatter", "uneven steps don't make it a huge-gap figure");
  assert.deepEqual(figureTable({ id: 1, kind: "comparison", chart_spec: spec, data, is_prediction: false }).columns, ["Name", "Income ($)", "Life (years)"]);
  const dot = '<g transform="matrix(1 0 0 1 10.5 20)"><path fill="#a9b8c9" stroke="none" d="M 4.47 0 C 4.47 2.47 2.47 4.47 0 4.47 C -2.47 4.47 -4.47 2.47 -4.47 0 C -4.47 -2.47 -2.47 -4.47 -0 -4.47 C 2.47 -4.47 4.47 -2.47 4.47 -0"/></g>';
  assert.equal(compactSvg(dot), '<circle cx="10.5" cy="20" r="4.47" fill="#a9b8c9"/>');
});
