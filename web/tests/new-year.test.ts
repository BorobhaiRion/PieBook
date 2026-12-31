import assert from "node:assert/strict";
import { test } from "node:test";
import { isNewYear } from "../src/lib/new-year.ts";

test("the New Year greeting is up for exactly three days in Bangladesh", () => {
  const at = (time: string) => isNewYear(Date.parse(time));
  assert.deepEqual([at("2026-12-31T23:59:59+06:00"), at("2027-01-01T00:00:00+06:00"), at("2027-01-03T23:59:59+06:00"), at("2027-01-04T00:00:00+06:00")], [false, true, true, false]);
});
