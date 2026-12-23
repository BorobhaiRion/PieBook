"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { saveCity } from "../(desk)/account/actions";
import { CITY_CHOICES, cityOf, degrees, type CityWeather } from "@/lib/forecast";

/** Seven days for the city a reader looks at. Until they choose one, `children` stands in its place. */
export default function CityWeek({ cities, asked, mine, signedIn, children }: { cities: CityWeather[]; asked?: string; mine: string | null; signedIn: boolean; children: ReactNode }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const known = (slug: string | null | undefined) => cities.find((c) => c.slug === slug);
  const city = known(chosen) ?? known(asked) ?? known(mine);

  function choose(slug: string) {
    setChosen(slug);
    // So the address can be shared, and a reload keeps the city.
    history.replaceState(history.state, "", `/weather?city=${slug}`);
  }

  return (
    <section aria-label="One city" className="min-w-0">
      <label className="mb-6 block max-w-xs text-sm font-semibold">
        City
        <select value={city?.slug ?? ""} onChange={(e) => choose(e.target.value)} className="field mt-1.5 min-h-11 font-normal">
          {!city && <option value="" disabled>Choose a city</option>}
          {CITY_CHOICES.filter((c) => known(c.slug)).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
      </label>
      {city ? <Week key={city.slug} city={city} mine={mine === city.slug} signedIn={signedIn} /> : children}
    </section>
  );
}

function Week({ city, mine, signedIn }: { city: CityWeather; mine: boolean; signedIn: boolean }) {
  const [state, save, pending] = useActionState(saveCity, {});
  const { name, country } = cityOf(city.slug)!;
  const low = Math.min(...city.days.map((d) => d.low)), high = Math.max(...city.days.map((d) => d.high));
  const at = (t: number) => ((t - low) / (high - low || 1)) * 100;

  return (
    <>
      <h2 className="text-3xl font-bold">{name}</h2>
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
      <div className="mt-5 min-h-10 text-sm">
        {mine || state.message ? <p role="status">{name} is your city. The front page shows its weather.</p>
          : signedIn ? (
            <form action={save} className="flex flex-wrap items-center gap-4">
              <input type="hidden" name="city" value={city.slug} />
              <button disabled={pending} className="btn-quiet">{pending ? "Saving…" : `Make ${name} my city`}</button>
              {state.error && <p role="alert" className="text-red-700">{state.error}</p>}
            </form>
          ) : <p><Link href={`/login?next=${encodeURIComponent(`/weather?city=${city.slug}`)}`} className="link">Sign in or create an account</Link> to see your own city on the front page.</p>}
      </div>
    </>
  );
}
