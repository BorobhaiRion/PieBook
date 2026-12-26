import assert from "node:assert/strict";
import { test } from "node:test";
import { isWish, wantsColumns, withWish } from "../src/lib/apply.ts";
import { verdict } from "../src/lib/verdict.ts";

const ai = { model: "m", passed: true, reasons: "Title and figure agree." };
const clean = { from: "page" as const, missing: [], stray: [], ai };

test("a story passes only when the numbers and the AI agree, against the page itself", () => {
  assert.deepEqual(verdict(clean), { verifier: "m", passed: true, reasons: "AI check: Title and figure agree." });
  for (const problem of [{ missing: [5] }, { stray: [7] }, { from: "passage" as const }, { from: null }, { ai: { ...ai, passed: false } }, { ai: null }]) assert.equal(verdict({ ...clean, ...problem }).passed, false, JSON.stringify(problem));
});

test("the moderator reads what the AI said, also when the page or a number is missing", () => {
  assert.match(verdict({ ...clean, from: null }).reasons, /could not be read automatically.*AI check: Title/);
  assert.match(verdict({ ...clean, from: "passage", missing: [5, 6] }).reasons, /passage the reporter pasted.*source: 5, 6\..*AI check/);
  assert.match(verdict({ ...clean, ai: null }).reasons, /Every number appears.*No AI model/);
  assert.ok(verdict({ ...clean, ai: { ...ai, reasons: "x".repeat(3000) } }).reasons.length <= 1000);
});

test("an application says what someone wants to write", () => {
  assert.ok(isWish("both") && !isWish("toString") && !isWish(""));
  assert.ok(wantsColumns(withWish("columns", "Because.")) && wantsColumns(withWish("both", "Because.")));
  assert.ok(!wantsColumns(withWish("news", "Wants to write: columns\n")) && !wantsColumns("An old application about columns"));
  assert.ok(withWish("news", "y".repeat(3000)).length <= 2000);
});
