import assert from "node:assert/strict";
import { test } from "node:test";
import { CITIES, cityOf, comingDays, degrees, extremes, readForecast, skyWords, weatherHeadline, type MetForecast } from "../src/lib/forecast.ts";

const HOUR = 3600_000, dhaka = cityOf("dhaka")!;

/** Hourly for 54 hours, then every six, as MET Norway sends it. Temperature follows Dhaka's clock: 14 at 2 am, 26 at 2 pm. */
function forecast(start: string, days = 9): MetForecast {
  const from = Date.parse(start), temp = (at: number) => 20 + 6 * Math.cos(((((at / HOUR) + 6) % 24) - 14) / 24 * 2 * Math.PI);
  const timeseries: MetForecast["properties"]["timeseries"] = [];
  for (let at = from; at < from + days * 24 * HOUR;) {
    const hourly = at < from + 54 * HOUR || at % (6 * HOUR) !== 0;
    const inside = Array.from({ length: 7 }, (_, i) => temp(at + i * HOUR));
    timeseries.push({ time: new Date(at).toISOString(), data: {
      instant: { details: { air_temperature: temp(at) } },
      ...(hourly && { next_1_hours: { summary: { symbol_code: "rain" }, details: { precipitation_amount: 0.5 } } }),
      next_6_hours: { summary: { symbol_code: "partlycloudy_day" }, details: { precipitation_amount: 3, air_temperature_max: Math.max(...inside), air_temperature_min: Math.min(...inside) } },
    } });
    at += hourly ? HOUR : 6 * HOUR;
  }
  return { properties: { timeseries } };
}

test("a forecast becomes the next 24 hours and seven whole days, by the city's clock", () => {
  const w = readForecast(dhaka, forecast("2026-12-23T07:00:00Z"))!; // 1 pm in Dhaka
  assert.deepEqual([w.low, w.high, w.rain], [14, 26, 12]);
  assert.equal(w.days.length, 7);
  assert.deepEqual([w.days[0].label, w.days[1].label], ["Rest of today", "Thursday 24 Dec"]);
  assert.deepEqual([w.days[1].low, w.days[1].high, w.days[1].rain, w.days[1].sky], [14, 26, 12, "Partly cloudy"]);
  for (const d of w.days.slice(1)) assert.deepEqual([d.low, d.high, d.rain], [14, 26, 12], `${d.label}: rain isn't counted twice where hours turn into blocks of six`);
  assert.equal(readForecast(dhaka, forecast("2026-12-22T19:00:00Z"))!.days[0].label, "Today", "1 am");
  assert.equal(readForecast(dhaka, forecast("2026-12-23T16:00:00Z"))!.days[0].label, "Thursday 24 Dec", "10 pm: no today left");
  for (const [when, first] of [["2026-12-23T07:00:00Z", "Thursday 24 Dec"], ["2026-12-22T19:00:00Z", "Thursday 24 Dec"], ["2026-12-23T16:00:00Z", "Thursday 24 Dec"]]) {
    assert.equal(comingDays(readForecast(dhaka, forecast(when))!.days)[0].label, first, `tomorrow comes first, asked at ${when}`);
  }
  assert.equal(readForecast(dhaka, forecast("2026-12-23T07:00:00Z", 3))!.days.length, 3, "a day the forecast only starts is left out");
  assert.equal(readForecast(dhaka, forecast("2026-12-23T07:00:00Z", 0.5)), null);
  assert.equal(readForecast(dhaka, { properties: { timeseries: [] } }), null);
});

test("weather in words", () => {
  assert.deepEqual(["clearsky_night", "fair_day", "lightrainshowersandthunder_day", "heavysnow", "lightssleetshowersandthunder_day", "rain", "newcode", undefined].map(skyWords),
    ["Clear", "Mostly clear", "Light rain showers, thunder", "Heavy snow", "Light sleet showers, thunder", "Rain", "", ""]);
  assert.deepEqual([degrees(-3), degrees(0), degrees(26)], ["−3°C", "0°C", "26°C"]);
  const city = (slug: string, low: number, high: number) => ({ slug, low, high, rain: 0, days: [] });
  assert.equal(weatherHeadline([city("dhaka", 14, 26), city("riyadh", 12, 33), city("moscow", -15, -8)]), "Riyadh reaches 33°C in the next 24 hours, while Moscow falls to −15°C");
});

test("the day's records", () => {
  const city = (slug: string, low: number, high: number, rain = 0) => ({ slug, low, high, rain, days: [] });
  const cities = [city("dhaka", 14, 26), city("riyadh", 12, 33), city("moscow", -15, -8), city("lagos", 27, 32, 9)];
  assert.deepEqual(extremes(cities).map((e) => [e.label, e.slug, e.value]),
    [["Warmest", "riyadh", "33°C"], ["Coldest", "moscow", "−15°C"], ["Wettest", "lagos", "9 mm"], ["Biggest change", "riyadh", "12°C to 33°C"]]);
  assert.ok(!extremes(cities.slice(0, 3)).some((e) => e.label === "Wettest"), "dry everywhere");
});

test("the city list is sound", () => {
  assert.equal(CITIES.length, 20);
  assert.equal(new Set(CITIES.map((c) => c.slug)).size, 20);
  for (const c of CITIES) {
    assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180);
    assert.doesNotThrow(() => new Intl.DateTimeFormat("en-GB", { timeZone: c.zone }), c.name);
    assert.ok([c.lat, c.lon].every((n) => (String(n).split(".")[1] ?? "").length <= 4), "MET Norway refuses more than 4 decimals");
  }
});
