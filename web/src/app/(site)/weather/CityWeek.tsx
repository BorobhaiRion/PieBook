"use client";

import { useState, useSyncExternalStore } from "react";
import { cityOf, degrees, HOME, type CityWeather } from "@/lib/forecast";

const KEY = "piebook-city";
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const never = () => () => {};

/** Seven days for one city. The reader's choice stays on their own device. */
export default function CityWeek({ cities, asked }: { cities: CityWeather[]; asked?: string }) {
  const saved = useSyncExternalStore(never, read, () => null);
  const [chosen, setChosen] = useState<string | null>(null);
  const known = (slug: string | null | undefined) => cities.find((c) => c.slug === slug);
  const city = known(chosen) ?? known(asked) ?? known(saved) ?? known(HOME) ?? cities[0];
  const { name, country } = cityOf(city.slug)!;
  const low = Math.min(...city.days.map((d) => d.low)), high = Math.max(...city.days.map((d) => d.high));
  const at = (t: number) => ((t - low) / (high - low || 1)) * 100;

  function choose(slug: string) {
    setChosen(slug);
    try { localStorage.setItem(KEY, slug); } catch { /* private window: it works, only the choice is forgotten */ }
    // So the address can be shared, and a reload keeps the city.
    history.replaceState(history.state, "", `/weather?city=${slug}`);
  }

  return (
    <section aria-labelledby="week" className="min-w-0">
      <label className="mb-6 block max-w-xs text-sm font-semibold">
        City
        <select value={city.slug} onChange={(e) => choose(e.target.value)} className="field mt-1.5 min-h-11 font-normal">
          {[...cities].sort((a, b) => cityOf(a.slug)!.name.localeCompare(cityOf(b.slug)!.name)).map((c) => <option key={c.slug} value={c.slug}>{cityOf(c.slug)!.name}</option>)}
        </select>
      </label>
      <h2 id="week" className="text-3xl font-bold">{name}</h2>
      <p className="text-sm text-muted">{country}</p>
      <p className="mt-3 flex items-baseline gap-3" aria-live="polite">
        <span className="font-serif text-6xl leading-none font-bold tabular-nums">{degrees(city.high)}</span>
        <span className="text-muted">highest in the next 24 hours, lowest {degrees(city.low)}</span>
      </p>
      <table className="mt-6 w-full text-left text-sm tabular-nums">
        <caption className="sr-only">Forecast for {name}, day by day</caption>
        <thead className="sr-only"><tr><th scope="col">Day</th><th scope="col">Sky</th><th scope="col">Lowest and highest</th><th scope="col">Rain or snow</th></tr></thead>
        <tbody>
          {city.days.map((d) => (
            <tr key={d.label} className="border-t border-rule">
              <th scope="row" className="py-3 pr-3 align-middle font-semibold">
                {d.label}
                <span className="block font-normal text-muted sm:hidden">{d.sky}</span>
              </th>
              <td className="hidden py-3 pr-3 text-muted sm:table-cell">{d.sky}</td>
              <td className="w-[45%] py-3">
                <span className="flex items-center gap-2">
                  <span className="w-9 shrink-0 text-right">{degrees(d.low).slice(0, -1)}</span>
                  <span aria-hidden className="relative h-2.5 min-w-0 flex-1">
                    <span className="absolute inset-y-0 bg-[#257de0]" style={{ left: `${at(d.low)}%`, width: `max(3px, ${at(d.high) - at(d.low)}%)` }} />
                  </span>
                  <span className="w-9 shrink-0 font-semibold">{degrees(d.high).slice(0, -1)}</span>
                </span>
              </td>
              <td className="py-3 pl-3 text-right whitespace-nowrap">{d.rain ? `${d.rain} mm` : <span className="text-muted">Dry</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
