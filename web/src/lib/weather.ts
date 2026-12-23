import "server-only";
import { cacheLife } from "next/cache";
import { CITIES, readForecast, type City, type CityWeather, type MetForecast } from "./forecast";
import { SITE_URL } from "./site";

export type Weather = { cities: CityWeather[]; updated: string };

// Their terms: say who is asking, keep what you got, and never ask again before it expires (about half an hour).
// https://api.met.no/doc/TermsOfService
const BASE = process.env.WEATHER_BASE_URL || "https://api.met.no";
const AGENT = `PieBook/1.0 ${SITE_URL.startsWith("https://") ? SITE_URL : "https://pie-book.vercel.app"}`;
const AT_ONCE = 5, FEWEST = 10;

async function ask(city: City): Promise<CityWeather | null> {
  try {
    const res = await fetch(`${BASE}/weatherapi/locationforecast/2.0/complete?lat=${city.lat}&lon=${city.lon}`, { headers: { "user-agent": AGENT }, signal: AbortSignal.timeout(8_000) });
    // 203: still works, but this version of the service will end.
    if (res.status === 203) console.warn("MET Norway will retire this forecast version");
    return res.ok ? readForecast(city, (await res.json()) as MetForecast) : null;
  } catch {
    return null; // one city less is no reason to lose the others
  }
}

/** Forecasts for the cities, shared by every visitor and server for an hour. Null when too few could be read. */
export async function getWeather(): Promise<Weather | null> {
  "use cache: remote";
  const cities: CityWeather[] = [];
  for (let i = 0; i < CITIES.length; i += AT_ONCE) {
    const found = (await Promise.all(CITIES.slice(i, i + AT_ONCE).map(ask))).filter((c) => c !== null);
    cities.push(...found);
    if (!found.length && !cities.length) break; // the service is down, so don't keep a reader waiting
  }
  if (cities.length < FEWEST) {
    cacheLife({ stale: 300, revalidate: 600, expire: 900 }); // tries again soon, but not for every visitor
    return null;
  }
  cacheLife({ stale: 300, revalidate: 3600, expire: 3 * 3600 });
  return { cities, updated: new Date().toISOString() };
}
