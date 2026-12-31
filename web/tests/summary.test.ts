import assert from "node:assert/strict";
import { test } from "node:test";
import { partsOf, shortly } from "../src/lib/summary.ts";

test("the credit stands apart from the story", () => {
  assert.deepEqual(partsOf("Prices rose by 5.2% in a year. Data: ILO, CC BY 4.0. Data: UN."), { text: "Prices rose by 5.2% in a year.", credit: "Data: ILO, CC BY 4.0. Data: UN." });
  assert.equal(partsOf("The Data: a story about numbers without any credit.").credit, "");
  assert.equal(partsOf("No credit here at all.").text, "No credit here at all.");
});

test("descriptions end at a sentence when they can", () => {
  const long = "Prices rose by 5.2% in a year, more than anybody had expected before. Rice led the way. ";
  assert.equal(shortly(long.repeat(3), 120), long.trim());
  const words = shortly("word ".repeat(80));
  assert.ok(words.length <= 160 && words.endsWith("word…"));
  assert.equal(shortly("Short and whole. Data: UN."), "Short and whole.");
});
