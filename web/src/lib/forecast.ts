/** Turns MET Norway's hourly forecasts into the few numbers a reader needs. No fetching here, so tests can use it. */

export type City = { slug: string; name: string; country: string; lat: number; lon: number; zone: string };

/** Large cities on every inhabited continent. None is the default: readers with an account can choose their own. */
export const CITIES: City[] = [
  { slug: "dhaka", name: "Dhaka", country: "Bangladesh", lat: 23.81, lon: 90.41, zone: "Asia/Dhaka" },
  { slug: "beijing", name: "Beijing", country: "China", lat: 39.9, lon: 116.41, zone: "Asia/Shanghai" },
  { slug: "cairo", name: "Cairo", country: "Egypt", lat: 30.04, lon: 31.24, zone: "Africa/Cairo" },
  { slug: "delhi", name: "Delhi", country: "India", lat: 28.61, lon: 77.21, zone: "Asia/Kolkata" },
  { slug: "istanbul", name: "Istanbul", country: "Türkiye", lat: 41.01, lon: 28.98, zone: "Europe/Istanbul" },
  { slug: "jakarta", name: "Jakarta", country: "Indonesia", lat: -6.21, lon: 106.85, zone: "Asia/Jakarta" },
  { slug: "johannesburg", name: "Johannesburg", country: "South Africa", lat: -26.2, lon: 28.05, zone: "Africa/Johannesburg" },
  { slug: "karachi", name: "Karachi", country: "Pakistan", lat: 24.86, lon: 67.01, zone: "Asia/Karachi" },
  { slug: "lagos", name: "Lagos", country: "Nigeria", lat: 6.52, lon: 3.38, zone: "Africa/Lagos" },
  { slug: "london", name: "London", country: "United Kingdom", lat: 51.51, lon: -0.13, zone: "Europe/London" },
  { slug: "los-angeles", name: "Los Angeles", country: "United States", lat: 34.05, lon: -118.24, zone: "America/Los_Angeles" },
  { slug: "mexico-city", name: "Mexico City", country: "Mexico", lat: 19.43, lon: -99.13, zone: "America/Mexico_City" },
  { slug: "moscow", name: "Moscow", country: "Russia", lat: 55.76, lon: 37.62, zone: "Europe/Moscow" },
  { slug: "nairobi", name: "Nairobi", country: "Kenya", lat: -1.29, lon: 36.82, zone: "Africa/Nairobi" },
  { slug: "new-york", name: "New York", country: "United States", lat: 40.71, lon: -74.01, zone: "America/New_York" },
  { slug: "paris", name: "Paris", country: "France", lat: 48.86, lon: 2.35, zone: "Europe/Paris" },
  { slug: "riyadh", name: "Riyadh", country: "Saudi Arabia", lat: 24.71, lon: 46.68, zone: "Asia/Riyadh" },
  { slug: "sao-paulo", name: "São Paulo", country: "Brazil", lat: -23.55, lon: -46.63, zone: "America/Sao_Paulo" },
  { slug: "sydney", name: "Sydney", country: "Australia", lat: -33.87, lon: 151.21, zone: "Australia/Sydney" },
  { slug: "tokyo", name: "Tokyo", country: "Japan", lat: 35.68, lon: 139.69, zone: "Asia/Tokyo" },
];

type Block = { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number; air_temperature_max?: number; air_temperature_min?: number } };
type Moment = { time: string; data: { instant: { details: { air_temperature?: number } }; next_1_hours?: Block; next_6_hours?: Block; next_12_hours?: Block } };
export type MetForecast = { properties: { timeseries: Moment[] } };

export type Day = { label: string; low: number; high: number; rain: number; sky: string };
export type CityWeather = { slug: string; low: number; high: number; rain: number; days: Day[] };

const HOUR = 3600_000;
const round = (n: number) => Math.round(n) + 0; // + 0: never "-0"
export const degrees = (n: number) => `${String(n).replace("-", "−")}°C`;

/** "lightrainshowersandthunder_day" as "Light rain showers, thunder". */
export function skyWords(code: string | undefined): string {
  const key = (code ?? "").replace(/_(day|night|polartwilight)$/, "");
  const plain: Record<string, string> = { clearsky: "Clear", fair: "Mostly clear", partlycloudy: "Partly cloudy", cloudy: "Cloudy", fog: "Fog" };
  if (plain[key]) return plain[key];
  // MET Norway spells some codes with a double s: "lightssnowshowersandthunder".
  const [, strength = "", kind, showers, thunder] = key.match(/^(light|heavy)?s?(rain|sleet|snow)(showers)?(andthunder)?$/) ?? [];
  if (!kind) return "";
  const words = `${strength} ${kind}${showers ? " showers" : ""}`.trim() + (thunder ? ", thunder" : "");
  return words[0].toUpperCase() + words.slice(1);
}

/** The next 24 hours and up to seven days, by the city's own clock. Null when the forecast is too short to use. */
export function readForecast(city: City, raw: MetForecast): CityWeather | null {
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: city.zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const local = (at: number) => {
    const p = Object.fromEntries(clock.formatToParts(at).map(({ type, value }) => [type, value]));
    return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
  };
  const series = raw.properties.timeseries;
  // Every reading with the time it stands for. Later in the week there is one for each six hours, with its own high and low.
  const readings = series.flatMap((m, i) => {
    const at = Date.parse(m.time), gap = i + 1 < series.length ? (Date.parse(series[i + 1].time) - at) / HOUR : 0;
    const now = m.data.instant.details.air_temperature;
    if (typeof now !== "number") return [];
    const block = gap >= 6 ? m.data.next_6_hours : gap ? m.data.next_1_hours : undefined;
    const inside = gap >= 6 ? [block?.details?.air_temperature_max, block?.details?.air_temperature_min].filter((t) => typeof t === "number") : [];
    // Six hours that cross midnight count for the day that holds most of them.
    return [{ at, end: at + gap * HOUR, ...local(at + (gap >= 6 ? 3 * HOUR : 0)), start: local(at), temps: gap >= 6 && inside.length ? inside : [now], rain: block?.details?.precipitation_amount ?? 0,
      sky: (m.data.next_12_hours ?? m.data.next_6_hours ?? m.data.next_1_hours)?.summary?.symbol_code }];
  });
  if (!readings.length) return null;
  const from = readings[0].at, soon = readings.filter((r) => r.at < from + 24 * HOUR);
  if (soon.length < 20) return null;
  const span = (rs: typeof readings) => {
    const temps = rs.flatMap((r) => r.temps);
    return { low: round(Math.min(...temps)), high: round(Math.max(...temps)), rain: Math.round(rs.reduce((sum, r) => sum + r.rain, 0)) };
  };

  const dates = [...new Set(readings.map((r) => r.date))].slice(0, 8), today = readings[0].start;
  const days = dates.flatMap((date) => {
    const rs = readings.filter((r) => r.date === date), last = rs[rs.length - 1], isToday = date === today.date;
    // The forecast ends in the middle of a day, which would lose that day's warmest hours.
    if (!isToday && last.end - rs[0].at < 18 * HOUR) return [];
    // Late in the evening there is no today left to speak of.
    if (isToday && today.hour >= 21) return [];
    const noon = rs.reduce((a, r) => (Math.abs(r.hour - 9) < Math.abs(a.hour - 9) ? r : a));
    const label = isToday ? (today.hour >= 6 ? "Rest of today" : "Today") : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
    return [{ label, ...span(rs), sky: skyWords(noon.sky) }];
  }).slice(0, 7);
  return { slug: city.slug, ...span(soon), days };
}

/** The days after today. Late in the evening the list has no today, and must not lose tomorrow instead. */
export const comingDays = (days: Day[]) => days.filter((d) => !/today$/i.test(d.label));

export const cityOf = (slug: string) => CITIES.find((c) => c.slug === slug);
/** For lists to choose from, by name. */
export const CITY_CHOICES = CITIES.map(({ slug, name }) => ({ slug, name })).sort((a, b) => a.name.localeCompare(b.name));

const most = (cities: CityWeather[], rate: (c: CityWeather) => number) => cities.reduce((a, c) => (rate(c) > rate(a) ? c : a));

/** The day's records among the cities. Leaves out the wettest when it stays dry everywhere. */
export function extremes(cities: CityWeather[]): { label: string; slug: string; value: string }[] {
  const hot = most(cities, (c) => c.high), cold = most(cities, (c) => -c.low), wet = most(cities, (c) => c.rain), swing = most(cities, (c) => c.high - c.low);
  return [
    { label: "Warmest", slug: hot.slug, value: degrees(hot.high) },
    { label: "Coldest", slug: cold.slug, value: degrees(cold.low) },
    ...(wet.rain ? [{ label: "Wettest", slug: wet.slug, value: `${wet.rain} mm` }] : []),
    { label: "Biggest change", slug: swing.slug, value: `${degrees(swing.low)} to ${degrees(swing.high)}` },
  ];
}

/** "Riyadh reaches 33°C in the next 24 hours, while Moscow falls to −15°C". */
export function weatherHeadline(cities: CityWeather[]): string {
  const hot = most(cities, (c) => c.high), cold = most(cities, (c) => -c.low);
  return `${cityOf(hot.slug)!.name} reaches ${degrees(hot.high)} in the next 24 hours, while ${cityOf(cold.slug)!.name} falls to ${degrees(cold.low)}`;
}
