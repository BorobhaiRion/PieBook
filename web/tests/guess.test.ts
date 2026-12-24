import assert from "node:assert/strict";
import { test } from "node:test";
import { arrangeFront } from "../src/lib/front.ts";
import { candidates, closerThan, middleGuess, roundUp, sliderProblem, suggestSlider, tellsAnswer, valueAt, verdict, withUnit } from "../src/lib/guess.ts";
import { buildFigure } from "../src/lib/figure.ts";
import { banglaCaption, bestToPost, englishCaption, firstComment, instagramCaption, opening, questionCaption, strayNumbers, toldBy } from "../src/lib/post.ts";
import { isStaffPage, readerCount, sharedLink, visitSource } from "../src/lib/visit.ts";
import type { Story } from "../src/lib/types.ts";

const slider = { low: 0, high: 50, step: 1 };
const story = (o: Partial<Story>) => ({ id: 1, score: 0, topic: "Economy", title: "Rice costs 12% more", summary: "It rose.", published_at: "2026-12-24T00:00:00Z",
  figure: { id: 1, ...buildFigure("bar", [{ x: "Rice", y: 12 }, { x: "Oil", y: 9 }, { x: "Salt", y: 3 }], "Food", "Price change (%)") }, ...o }) as Story;

test("values are written with their unit", () => {
  assert.deepEqual([withUnit(40, "%"), withUnit(1.2, "$ million"), withUnit(-5, "°C"), withUnit(1200, "people"), withUnit(-3, "$"), withUnit(7, "")], ["40%", "$1.2 million", "−5°C", "1,200 people", "−$3", "7"]);
  assert.equal(valueAt({ low: 0, step: 0.1 }, 3), 0.3);
});

test("the middle guess, and how many were further off", () => {
  const counts = { "5": 1, "30": 1, "40": 18 };
  assert.equal(middleGuess(slider, counts), 40);
  assert.equal(middleGuess(slider, { "10": 11, "50": 9 }), 10, "wild guesses don't pull it");
  assert.equal(closerThan(slider, counts, 5, 12), 95);
  assert.equal(closerThan(slider, counts, 40, 12), 0, "a tie is not better");
  assert.deepEqual([12, 15, 40, 2].map((mine) => verdict(slider, mine, 12)), ["exact", "close", "high", "low"]);
});

test("suggested sliders are valid and don't give the answer away by their position", () => {
  for (const [answer, unit] of [[12, "%"], [0.72, "tonnes"], [2597, "$"], [-40.1, "%"], [135, "%"], [1.2, "million"], [33.9, "$ billion"], [1000000, ""]] as const) {
    const places = [0, 1, 2].map((seed) => {
      const s = suggestSlider(answer, unit, seed);
      assert.equal(sliderProblem(s, answer), null, `${answer} ${JSON.stringify(s)}`);
      return (answer - s.low) / (s.high - s.low);
    });
    if (unit !== "%") assert.ok(new Set(places).size > 1, String(answer));
  }
  assert.deepEqual([roundUp(3), roundUp(21), roundUp(0.6), roundUp(100)], [5, 25, 1, 100]);
  for (const bad of [{ low: 0, high: 50, step: 3 }, { low: 0, high: 5, step: 1 }, { low: 0, high: 500, step: 1 }, { low: 20, high: 70, step: 1 }, { low: 5, high: 0, step: 1 }, { low: 0, high: NaN, step: 1 }]) assert.ok(sliderProblem(bad, 12), JSON.stringify(bad));
});

test("a question never holds its answer, and grave subjects are never a game", () => {
  assert.ok(tellsAnswer("Is it 1,200 people?", 1200) && tellsAnswer("Prices fell 40.1%?", -40.1));
  assert.ok(!tellsAnswer("How much did rice cost in 2026?", 12));
  const [c] = candidates([story({})]);
  assert.deepEqual([c.unit, c.values.length], ["%", 3]);
  assert.deepEqual(candidates([story({ topic: "War & conflict" }), story({ title: "Road deaths rise 12%" }), story({ topic: "Health" }), story({ figure: null })]), []);
});

test("the guessed story stays off the front page, and rankings stay true", () => {
  const list = [5, 4, 3, 2].map((score, i) => story({ id: i + 1, score, published_at: `2026-12-2${4 - i}T00:00:00Z` }));
  const front = arrangeFront(list, 1), all = [front.lead!, ...front.beside, ...front.second, ...front.latest, ...front.popular.map((p) => p.story)];
  assert.ok(all.every((s) => s.id !== 1));
  assert.ok(front.popular.every((p) => p.rank === p.story.id), "the hidden story keeps its place, so nobody else is called number 1");
});

test("the post to share prefers Bangladesh, and drafts are checked for stray numbers", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  const best = bestToPost([story({ id: 1, score: 3 }), story({ id: 2, title: "Onions cost less in Bangladesh" }), story({ id: 3 }), story({ id: 4, published_at: "2026-12-01T00:00:00Z", score: 9 })], now);
  assert.deepEqual(best.map((s) => s.id), [2, 1, 3]);
  assert.equal(opening("Prices rose 3.5% in May. Oil led. Data: World Bank, CC BY 4.0."), "Prices rose 3.5% in May. Oil led.");
  assert.deepEqual(strayNumbers("দাম ৩.৫% বেড়েছে, ২০২৬ সালে ১,২০০ টাকা", "Up 3.5% in 2026"), ["1200"]);
});

test("links stay out of the captions and stand in the first comment", () => {
  const link = "https://a.b/guess/1?from=share";
  const words = [englishCaption({ ...story({}), source_name: "WFP" }), questionCaption("How much?"), banglaCaption("কত?", true), instagramCaption({ title: "How much?" }, "কত?"), instagramCaption(toldBy({ ...story({}), source_name: "WFP" }))];
  assert.ok(words.every((w) => !w.includes("http")));
  assert.ok([true, false].every((asks) => firstComment(link, asks).endsWith(link)));
  assert.ok(words[3].startsWith("কত?\n\nHow much?") && words[3].includes("link in bio"));
  assert.ok(words[4].includes("Data: WFP") && words[4].includes("surprised you") && words[4].includes("#Economy"));
  assert.ok(!instagramCaption(toldBy({ ...story({ topic: "War & conflict", title: "Ukraine had the most deaths" }), source_name: "UCDP" })).includes("surprised"), "no chatty question under grave news");
  assert.ok(words.every((w) => (w.match(/#/g) ?? []).length <= 5));
});

test("shared links count as social, and a device counts once a month", () => {
  assert.equal(sharedLink("https://a.b/story/1"), "https://a.b/story/1?from=share");
  assert.deepEqual(["?from=share", "?fbclid=x", "?q=1", ""].map((q) => visitSource("", "a.b", q)), ["social", "social", "direct", "direct"]);
  let kept: string | null = null;
  const come = (day: string) => { const r = readerCount(kept, day); kept = r.keep; return r.count; };
  assert.deepEqual(["2026-12-24", "2026-12-24", "2026-12-25", "2026-12-26", "2027-01-01", "2027-01-02"].map(come), ["new", null, "again", null, "new", "again"]);
  assert.equal(readerCount("nonsense", "2026-12-24").count, "new");
  assert.deepEqual(["/admin", "/moderate/guess", "/administration", "/"].map(isStaffPage), [true, true, false, false]);
});
