import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import Chart from "@/components/Chart";
import { NotConfigured } from "@/components/NotConfigured";
import { requireAdmin } from "@/lib/auth";
import { buildFigure } from "@/lib/figure";
import { missing } from "@/lib/stories";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Visitors" };

type Stats = {
  days: { day: string; views: number; visits: number }[];
  sources: { source: keyof typeof FROM; visits: number }[];
  pages: { page: string; title: string | null; views: number }[];
};
const FROM = { search: "Search engines", social: "Social networks and shared links", direct: "Typed in, bookmarked or from an app", other: "Other websites" };
const DAYS = 30;

export default function ReadersPage() {
  if (!supabaseConfigured) return <NotConfigured what="Visitor counts" />;
  return (
    <>
      <h1 className="mb-2 text-4xl font-bold">Visitors</h1>
      <p className="mb-8 max-w-prose text-sm text-muted">The last {DAYS} days, in UTC. These are totals without cookies, so one person who comes back twice counts as two visits.</p>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Readers /></Suspense>
    </>
  );
}

async function Readers() {
  await requireAdmin();
  const supabase = await createClient();
  const [{ data, error }, monthly] = await Promise.all([supabase.rpc("reader_stats", { p_days: DAYS }), supabase.rpc("monthly_readers")]);
  if (missing(error)) return <p className="text-muted">Visitor counts need the newest database update, 0011.</p>;
  if (error) throw new Error(error.message);
  const { days, sources, pages } = data as Stats;
  const total = (key: "views" | "visits", part = days) => part.reduce((sum, d) => sum + d[key], 0);
  if (!total("views")) return <p className="text-muted">Nobody has been counted yet. Open the front page and come back.</p>;
  const week = days.slice(-7);
  const n = (v: number) => v.toLocaleString("en-GB");
  const months = (monthly.data ?? []) as { month: string; readers: number; returned: number }[];
  const figure = { id: 0, ...buildFigure("line", days.flatMap((d) => [{ x: d.day, y: d.visits, series: "Visits" }, { x: d.day, y: d.views, series: "Pages opened" }]), "Day", "Count") };

  return (
    <div className="flex flex-col gap-12">
      <section>
        <h2 className="mb-2 text-2xl font-bold">Readers by month</h2>
        <p className="mb-4 max-w-prose text-sm text-muted">Each phone or computer counts once a month. “Came back” means on another day of the same month. Devices that have opened Moderate or Admin are left out, so your own visits don&apos;t count.</p>
        {monthly.error ? <p className="text-muted">Reader counts need the newest database update, 0017.</p> : months.length ? (
          <div className="max-w-md"><Table head={["Month", "Readers", "Came back"]} rows={months.map((m) => [new Date(m.month).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }), n(m.readers), n(m.returned)])} /></div>
        ) : <p className="text-muted">No readers have been counted yet.</p>}
      </section>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-6 lg:grid-cols-4">
        {[["Visits, last 7 days", total("visits", week)], ["Pages opened, last 7 days", total("views", week)], [`Visits, last ${DAYS} days`, total("visits")], [`Pages opened, last ${DAYS} days`, total("views")]].map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse border-t-2 border-ink pt-3"><dt className="text-sm text-muted">{label}</dt><dd className="font-serif text-4xl font-bold">{n(value as number)}</dd></div>
        ))}
      </dl>
      <Chart figure={figure} height={280} label="Visits and pages opened each day" />
      <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
        <Table title="Most opened" head={["Page", "Times opened"]} rows={pages.map((p) => [
          p.page.startsWith("/") ? <Link key={p.page} href={p.page} className="hover:underline">{p.title ?? (p.page === "/" ? "Front page" : p.page)}</Link> : "Pages that don't exist", n(p.views)])} />
        <Table title="Where visits come from" head={["From", "Visits"]} rows={sources.map((s) => [FROM[s.source], n(s.visits)])} />
      </div>
    </div>
  );
}

const Table = ({ title, head, rows }: { title?: string; head: string[]; rows: React.ReactNode[][] }) => (
  <section>
    {title && <h2 className="mb-2 text-2xl font-bold">{title}</h2>}
    <table className="w-full text-left text-sm tabular-nums">
      <thead><tr>{head.map((h, i) => <th key={h} scope="col" className={`py-2 font-semibold ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-rule">{r.map((c, j) => <td key={j} className={`py-2 ${j ? "pl-4 text-right" : ""}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  </section>
);
