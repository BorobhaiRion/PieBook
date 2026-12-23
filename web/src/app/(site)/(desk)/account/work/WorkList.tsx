import Link from "next/link";
import { longDate } from "@/lib/dates";
import { STATUS_LABEL, type Work } from "@/lib/my-work";

export const fixLink = (w: Work) => `/${w.kind === "story" ? "submit" : "write"}/${w.id}`;

/** Everything someone has sent in, sorted by whose turn it is. */
export default function WorkList({ work, both }: { work: Work[]; /** They write stories and columns, so each line says which it is. */ both: boolean }) {
  return (Object.keys(STATUS_LABEL) as Work["status"][]).map((status) => {
    const items = work.filter((w) => w.status === status);
    if (!items.length) return null;
    return (
      <section key={status} className="panel">
        <h2 className="text-2xl font-bold">{STATUS_LABEL[status]} <span className="font-sans text-base font-normal text-muted">{items.length}</span></h2>
        <ul className="mt-2 divide-y divide-rule">
          {items.map((w) => (
            <li key={`${w.kind}${w.id}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3.5">
              <div className="min-w-0 flex-1 basis-64">
                {status === "published"
                  ? <Link href={`/${w.kind === "story" ? "story" : "columns"}/${w.id}`} className="font-medium hover:underline">{w.title}</Link>
                  : <p className="font-medium">{w.title}</p>}
                <p className="mt-0.5 text-sm text-muted">{both && (w.kind === "story" ? "Story, sent " : "Column, sent ")}{!both && "Sent "}{longDate(w.created_at)}{status === "published" && !w.live && ", now in the archive"}</p>
                {w.feedback && status !== "pending_review" && (
                  <p className={`mt-2 max-w-prose border-l-4 px-4 py-2.5 text-sm whitespace-pre-wrap ${status === "changes_requested" ? "border-brand bg-wash" : "border-rule"}`}>
                    <span className="font-semibold">Moderator:</span> {w.feedback}
                  </p>
                )}
              </div>
              {status === "changes_requested" && <Link href={fixLink(w)} aria-label={`Fix and resubmit: ${w.title}`} className="btn">Fix and resubmit</Link>}
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
