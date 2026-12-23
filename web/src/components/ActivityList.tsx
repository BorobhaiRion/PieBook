import Link from "next/link";
import type { Activity } from "@/lib/activity";
import { longDate } from "@/lib/dates";
import { ROLES } from "@/lib/roles";

const DAY = 24 * 3600_000;
const dayOf = (iso: string) => iso.slice(0, 10);
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const utc = (iso: string) => new Date(iso).toISOString();

function dayName(day: string, now: number = Date.now()) {
  if (day === dayOf(new Date(now).toISOString())) return "Today";
  if (day === dayOf(new Date(now - DAY).toISOString())) return "Yesterday";
  return longDate(day);
}

/** What was decided, by whom, under the day it happened. */
export default function ActivityList({ items, now, compact }: { items: Activity[]; now?: number; /** For a few lines on another page: no days, no feedback. */ compact?: boolean }) {
  if (compact) {
    return (
      <ul className="divide-y divide-rule text-sm">
        {items.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-3">
            <p className="min-w-0 flex-1 basis-64"><Sentence a={a} /></p>
            <time dateTime={utc(a.at)} className="text-muted">{dayName(dayOf(utc(a.at)), now)}, {time(a.at)}</time>
          </li>
        ))}
      </ul>
    );
  }
  const days = [...new Set(items.map((a) => dayOf(utc(a.at))))];
  return (
    <div className="flex flex-col gap-9">
      {days.map((day) => (
        <section key={day}>
          <h2 className="border-t-2 border-ink pt-3 pb-1 text-xl font-bold">{dayName(day, now)}</h2>
          <ul className="divide-y divide-rule text-sm">
            {items.filter((a) => dayOf(utc(a.at)) === day).map((a) => (
              <li key={a.id} className="flex gap-4 py-3.5">
                <Mark action={a.action} />
                <div className="min-w-0 flex-1">
                  <p className="leading-relaxed"><Sentence a={a} /></p>
                  {a.note && <p className="mt-1.5 max-w-prose border-l-2 border-rule pl-3 break-words whitespace-pre-wrap text-muted">{a.note}</p>}
                </div>
                <time dateTime={utc(a.at)} className="shrink-0 text-muted tabular-nums">{time(a.at)}</time>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Yes, no, or a change. The sentence beside it says which, so this is only for the eye. */
function Mark({ action }: { action: Activity["action"] }) {
  const [sign, look] = /_publish|_approve|columns_on/.test(action) ? ["\u2713", "bg-green-700 text-white"]
    : /_reject|columns_off/.test(action) ? ["\u00d7", "bg-red-800 text-white"]
    : /_changes/.test(action) ? ["\u21a9", "bg-amber-400 text-ink"] : ["\u2022", "border border-neutral-500"];
  return <span aria-hidden className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${look}`}>{sign}</span>;
}

function Sentence({ a }: { a: Activity }) {
  const actor = <Person name={a.actor ?? (a.detail.outside ? "Someone with access to the database" : "A former member")} id={a.actor_id} />;
  const person = <Person name={a.person ?? "a former member"} id={a.person_id} />;
  const kind = a.action.startsWith("story") ? "story" : "column";
  const item = a.published ? <Link href={`/${kind === "story" ? "story" : "columns"}/${a.item_id}`} className="font-medium underline decoration-rule underline-offset-4 hover:decoration-ink">{a.title}</Link> : <span className="font-medium">{a.title}</span>;
  const by = a.person && a.person !== a.actor && <span className="text-muted"> by {person}</span>;
  const down = a.detail.taken_down;
  switch (a.action) {
    case "story_publish": case "column_publish": return <>{actor} approved the {kind} {item}{by}</>;
    case "story_changes": case "column_changes": return <>{actor} {down ? "took down" : "sent back"} the {kind} {item}{by}{down && " and asked for changes"}</>;
    case "story_reject": case "column_reject": return <>{actor} {down ? "took down for good" : "rejected"} the {kind} {item}{by}</>;
    case "role": return <>{actor} made {person} {a.detail.to ? ROLES[a.detail.to].as : "something else"}{a.detail.from && <span className="text-muted"> (was {ROLES[a.detail.from].as})</span>}</>;
    case "columns_on": return <>{actor} invited {person} to write columns</>;
    case "columns_off": return <>{actor} stopped columns by {person}</>;
    case "application_approve": return <>{actor} approved {person} as a reporter</>;
    case "application_reject": return <>{actor} rejected the application from {person}</>;
    case "ai_page": return <>{actor} changed the AI reporter&apos;s page</>;
  }
}

const Person = ({ name, id }: { name: string; id: string | null }) =>
  id ? <Link href={`/admin/people/${id}`} className="font-semibold hover:underline">{name}</Link> : <span className="font-semibold">{name}</span>;
