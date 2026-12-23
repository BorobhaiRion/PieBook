import Link from "next/link";

export type Todo = { key: string; text: string; note?: string | null; href: string; action: string };

/** What waits for this person, the first with the black button. */
export function TodoList({ items }: { items: Todo[] }) {
  return (
    <ul className="mt-3 divide-y divide-rule">
      {items.map((t, i) => (
        <li key={t.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3.5">
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-medium">{t.text}</p>
            {t.note && <p className="mt-1 line-clamp-3 max-w-prose text-sm text-muted">{t.note}</p>}
          </div>
          <Link href={t.href} aria-label={`${t.action}: ${t.text}`} className={i ? "btn-quiet" : "btn"}>{t.action}</Link>
        </li>
      ))}
    </ul>
  );
}

/** A row of large numbers, each under a black rule. */
export function Numbers({ items }: { items: { label: string; value: string | number; note?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-6 xl:grid-cols-4">
      {items.map((n) => (
        <div key={n.label} className="border-t-2 border-ink pt-3">
          <dt className="sr-only">{n.label}</dt>
          <dd>
            <span className="block font-serif text-4xl font-bold tabular-nums">{typeof n.value === "number" ? n.value.toLocaleString("en-GB") : n.value}</span>
            <span aria-hidden className="mt-1 block text-sm text-muted">{n.label}</span>
            {n.note && <span className="mt-0.5 block text-sm text-muted">{n.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
