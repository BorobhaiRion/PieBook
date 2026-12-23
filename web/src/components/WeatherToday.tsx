import Link from "next/link";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { cityOf, comingDays, degrees, extremes, weatherHeadline, type CityWeather } from "@/lib/forecast";
import { getWeather, type Weather } from "@/lib/weather";
import { SectionHeading } from "./StoryCard";

/** The forecast, and the reader's own city if they chose one in their account. */
async function load() {
  await connection();
  const [weather, user] = await Promise.all([getWeather().catch(() => null), getCurrentUser()]);
  return { weather, user, mine: weather?.cities.find((c) => c.slug === user?.city) };
}

/** The front page's weather: twenty cities on one scale. Hidden when there is no forecast. */
export default async function WeatherToday() {
  const { weather, user, mine } = await load();
  if (!weather) return null;
  return (
    <section>
      <SectionHeading title="Weather today" href="/weather" />
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[2fr_3fr]">
        <div>
          <h3 className="text-2xl leading-snug font-semibold sm:text-3xl">{weatherHeadline(weather.cities)}</h3>
          {mine ? <NextDays city={mine} /> : <Extremes weather={weather} />}
          <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/weather" className="link">Seven days for each city</Link>
            {!mine && <Link href={user ? "/account/settings#city" : "/login?next=/account/settings"} className="link">{user ? "Choose your city" : "Sign in to choose your city"}</Link>}
          </p>
        </div>
        <CityRanges weather={weather} mine={mine?.slug} />
      </div>
    </section>
  );
}

const rainWords = (rain: number) => (rain ? `about ${rain} mm of rain or snow` : "little or no rain");

/** One line near the top of the front page, because the full block stands far down. */
export async function WeatherLine() {
  const { weather, mine } = await load();
  if (!weather) return null;
  const [hot, cold] = extremes(weather.cities);
  return (
    <p className="flex flex-wrap items-center gap-x-4 border-t border-rule pt-2 text-sm">
      {mine
        ? <span><b className="font-semibold">{cityOf(mine.slug)!.name}, next 24 hours:</b> {degrees(mine.low)} to {degrees(mine.high)}, {rainWords(mine.rain)}</span>
        : <span><b className="font-semibold">World weather, next 24 hours:</b> from {cold.value} in {cityOf(cold.slug)!.name} to {hot.value} in {cityOf(hot.slug)!.name}</span>}
      <Link href="/weather" className="link inline-flex min-h-10 items-center">Weather in 20 cities</Link>
    </p>
  );
}

export const Extremes = ({ weather }: { weather: Weather }) => (
  <dl className="mt-5 text-sm tabular-nums">
    {extremes(weather.cities).map((e) => (
      <div key={e.label} className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5">
        <dt><span className="text-muted">{e.label}</span> <Link href={`/weather?city=${e.slug}`} prefetch={false} className="ml-1 font-semibold hover:underline">{cityOf(e.slug)!.name}</Link></dt>
        <dd className="font-semibold whitespace-nowrap">{e.value}</dd>
      </div>
    ))}
  </dl>
);

function NextDays({ city }: { city: CityWeather }) {
  const { name } = cityOf(city.slug)!;
  return (
    <>
      <p className="mt-4 text-neutral-700">In {name}, expect {degrees(city.low)} to {degrees(city.high)} and {rainWords(city.rain)}.</p>
      <h4 className="mt-6 text-sm font-semibold">The next days in {name}</h4>
      <ul className="mt-2 text-sm tabular-nums">
        {comingDays(city.days).slice(0, 5).map((d) => (
          <li key={d.label} className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5">
            <span><span className="font-semibold">{d.label}</span> <span className="ml-2 text-muted">{d.sky}</span></span>
            <span className="whitespace-nowrap">{d.rain > 0 && <span className="mr-3 text-muted">{d.rain} mm</span>}{degrees(d.low).slice(0, -1)} to <b className="font-semibold">{degrees(d.high).slice(0, -1)}</b></span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Each city's coldest and warmest hour on one scale, warmest city first. `mine`: the one to pick out. */
export function CityRanges({ weather, mine }: { weather: Weather; mine?: string }) {
  const cities = [...weather.cities].sort((a, b) => b.high - a.high || b.low - a.low);
  const low = Math.min(0, ...cities.map((c) => c.low)), high = Math.max(...cities.map((c) => c.high));
  // Room for the numbers on both sides of the bars.
  const at = (t: number) => 9 + ((t - low) / (high - low || 1)) * 82;
  return (
    <figure className="min-w-0">
      <p className="mb-2 text-sm font-semibold">Lowest and highest temperature in the next 24 hours (°C)</p>
      <ul className="text-[0.8125rem] tabular-nums">
        {cities.map((c) => {
          const city = cityOf(c.slug)!, home = c.slug === mine;
          return (
            <li key={c.slug}>
              <Link href={`/weather?city=${c.slug}`} prefetch={false} className="grid min-h-7 grid-cols-[6.25rem_1fr] items-center gap-2 hover:bg-wash">
                <span className={`truncate text-right ${home ? "font-semibold" : "text-muted"}`}>{city.name}</span>
                <span aria-hidden className="relative block h-7">
                  <span className="absolute inset-y-0 w-px bg-neutral-300" style={{ left: `${at(0)}%` }} />
                  <span className={`absolute top-1/2 h-2.5 -translate-y-1/2 ${home || !mine ? "bg-[#257de0]" : "bg-[#9dc3ee]"}`} style={{ left: `${at(c.low)}%`, width: `max(3px, ${at(c.high) - at(c.low)}%)` }} />
                  <span className="absolute top-1/2 -translate-x-full -translate-y-1/2 bg-white px-1" style={{ left: `${at(c.low)}%` }}>{degrees(c.low).slice(0, -2)}</span>
                  <span className="absolute top-1/2 -translate-y-1/2 bg-white px-1 font-semibold" style={{ left: `calc(${at(c.high)}% + 1px)` }}>{degrees(c.high).slice(0, -2)}</span>
                </span>
                <span className="sr-only">{`${degrees(c.low)} to ${degrees(c.high)}`}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <WeatherCredit weather={weather} />
    </figure>
  );
}

export const WeatherCredit = ({ weather }: { weather: Weather }) => (
  <figcaption className="mt-3 text-xs text-muted">
    Forecast by <a href="https://api.met.no/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">MET Norway</a>{" "}
    (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">CC BY 4.0</a>), summed up by PieBook. Read at {weather.updated.slice(11, 16)} UTC.
  </figcaption>
);
