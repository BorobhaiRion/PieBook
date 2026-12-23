import Link from "next/link";
import ActivityList from "./ActivityList";
import { listActivity, type Show } from "@/lib/activity";

const SIZE = 30;
export type Filter = { value: string; label: string; show?: Show; mine?: boolean };

/** One page of the record, with filters and a way back in time. Moderators and admins get their own filters. */
export default async function ActivityPage({ base, filters, query, empty }: { base: string; filters: Filter[]; query: { show?: string | string[]; before?: string | string[] }; empty: string }) {
  const filter = filters.find((f) => f.value === query.show) ?? filters[0];
  const before = Number(query.before);
  const from = Number.isSafeInteger(before) && before > 0 ? before : undefined;
  const found = await listActivity({ show: filter.show, mine: filter.mine, before: from, limit: SIZE + 1 });
  if (!found) return <p className="text-muted">This needs the newest database update, 0016.</p>;
  const items = found.slice(0, SIZE);
  const link = (value: string, start?: number) => {
    const p = new URLSearchParams({ ...(value && { show: value }), ...(start && { before: String(start) }) });
    return `${base}${p.size ? `?${p}` : ""}`;
  };
  return (
    <>
      <nav aria-label="Show" className="mb-7 flex gap-2 overflow-x-auto py-0.5 text-sm whitespace-nowrap [scrollbar-width:none]">
        {filters.map((f) => (
          <Link key={f.value} href={link(f.value)} aria-current={f === filter ? "true" : undefined}
            className={`flex min-h-10 items-center rounded-sm border px-3 font-medium ${f === filter ? "border-ink bg-ink text-white" : "border-neutral-400 hover:border-ink hover:bg-wash"}`}>{f.label}</Link>
        ))}
      </nav>
      {items.length ? <ActivityList items={items} /> : <p className="text-muted">{from ? "There is nothing older." : empty}</p>}
      {(from || found.length > SIZE) && (
        <nav aria-label="Pages" className="mt-8 flex justify-between">
          {from ? <Link href={link(filter.value)} className="btn-quiet">Back to the newest</Link> : <span />}
          {found.length > SIZE && <Link href={link(filter.value, items[items.length - 1].id)} className="btn-quiet">Older</Link>}
        </nav>
      )}
      {items.length > 0 && <p className="mt-6 text-xs text-muted">Times are in UTC.</p>}
    </>
  );
}
