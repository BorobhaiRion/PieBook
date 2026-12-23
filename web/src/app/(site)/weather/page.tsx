import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle } from "@/components/StoryList";
import { CityRanges, Extremes } from "@/components/WeatherToday";
import { getCurrentUser } from "@/lib/auth";
import { cityOf } from "@/lib/forecast";
import { getWeather } from "@/lib/weather";
import CityWeek from "./CityWeek";

export const metadata: Metadata = {
  title: "Weather in twenty cities",
  description: "The next 24 hours in twenty of the world's large cities on one scale, and seven days for each.",
  alternates: { canonical: "/weather" },
};

export default function WeatherPage({ searchParams }: PageProps<"/weather">) {
  return (
    <>
      <PageTitle title="Weather" />
      <Suspense fallback={<div role="status" aria-label="Loading the forecast" className="skeleton h-96" />}><Forecast searchParams={searchParams} /></Suspense>
    </>
  );
}

async function Forecast({ searchParams }: Pick<PageProps<"/weather">, "searchParams">) {
  await connection();
  const [{ city }, weather, user] = await Promise.all([searchParams, getWeather().catch(() => null), getCurrentUser()]);
  if (!weather) return <p className="border-t border-rule pt-4 text-muted">The forecast can&apos;t be read right now. Please try again in a few minutes.</p>;
  const asked = typeof city === "string" && cityOf(city) ? city : undefined;
  return (
    <>
      <div className="grid gap-x-16 gap-y-14 lg:grid-cols-2">
        {/* The key makes a click on another city in the chart count as a new choice. */}
        <CityWeek key={asked} cities={weather.cities} asked={asked} mine={user?.city ?? null} signedIn={!!user}>
          <h2 className="text-2xl font-bold">Around the world, next 24 hours</h2>
          <Extremes weather={weather} />
        </CityWeek>
        <CityRanges weather={weather} mine={user?.city ?? undefined} />
      </div>
      <p className="mt-12 max-w-[65ch] border-l-4 border-neutral-400 bg-wash px-4 py-3 text-sm">
        A forecast is an estimate and can change. Days follow each city&apos;s own clock. PieBook gives no storm, flood or heat warnings: for those, follow your national weather service.
      </p>
    </>
  );
}
