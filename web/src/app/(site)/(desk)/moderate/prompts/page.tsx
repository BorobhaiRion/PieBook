import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { aiConfig } from "@/lib/ai";
import { requireStaff } from "@/lib/auth";
import { longDate } from "@/lib/dates";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { savePrompt } from "./actions";
import Decision from "./Decision";
import PromptForm from "./PromptForm";

export const metadata: Metadata = { title: "Ask the AI" };

type Prompt = {
  id: number; prompt: string; run_on: string; asked_by: string | null; is_own: boolean;
  status: "asking" | "waiting" | "done" | "failed" | "refused"; attempts: number; error: string | null;
  story_id: number | null; story_title: string | null; story_status: string | null;
  /** Since 0018: why it needed permission, whether an admin allowed it, and whether it waits for a quieter day. */
  over_limit?: string | null; allowed?: boolean; held?: boolean;
};

const DAYS_SHOWN = 21;

export default function PromptsPage({ searchParams }: PageProps<"/moderate/prompts">) {
  if (!supabaseConfigured) return <NotConfigured what="Creative prompts" />;
  return (
    <>
      <h1 className="mb-6 text-4xl font-bold">Ask the AI</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading prompts…</p>}><Prompts searchParams={searchParams} /></Suspense>
    </>
  );
}

async function Prompts({ searchParams }: Pick<PageProps<"/moderate/prompts">, "searchParams">) {
  const user = await requireStaff();
  const { again } = await searchParams;
  const supabase = await createClient();
  const [list, limit, coming] = await Promise.all([
    supabase.rpc("creative_prompt_list"),
    supabase.rpc("creative_limit"),
    supabase.rpc("creative_calendar", { p_days: DAYS_SHOWN }),
  ]);
  const problem = list.error ?? limit.error ?? coming.error;
  if (problem) throw new Error(problem.message);
  const prompts = list.data as Prompt[];
  const [{ stories, days }] = limit.data as { stories: number; days: number }[];
  const calendar = coming.data as { day: string; free: boolean }[];
  const today = calendar[0].day;
  const open = calendar.filter((d) => d.free).map((d) => d.day);
  const waiting = prompts.filter((p) => p.status === "waiting");
  const asking = prompts.filter((p) => p.status === "asking");
  const past = prompts.filter((p) => p.status !== "waiting" && p.status !== "asking");
  const admin = user.role === "admin";
  const label = (day: string) => (day === today ? `Today, ${longDate(day)}` : longDate(day));

  return (
    <div className="flex flex-col gap-12">
      {asking.length > 0 && (
        <section id="permission" className="border-t-2 border-amber-500 bg-amber-50 p-4 sm:p-6">
          <h2 className="text-2xl font-bold">{admin ? "Asking for your permission" : "Waiting for an admin's permission"}</h2>
          <ul className="mt-2 divide-y divide-amber-300">
            {asking.map((p) => (
              <li key={p.id} className="py-4 last:pb-0">
                <p className="font-serif text-lg leading-snug font-semibold">{p.prompt}</p>
                <p className="mt-1 text-sm text-muted">Asked by {p.is_own ? "you" : p.asked_by ?? "a former moderator"} for {longDate(p.run_on)}</p>
                <p className="mt-2 max-w-prose text-sm text-amber-950">
                  <strong>{admin ? "This request from a moderator can go over your free tier limit." : "This can go over the free tier limit."}</strong> {p.over_limit}
                  {admin && " Allowing it never costs money, but the AI may stop until the next day, and fewer news stories may arrive."}
                </p>
                {admin ? <Decision id={p.id} /> : p.is_own && <CancelQuestion id={p.id} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section id="ask">
        <h2 className="text-2xl font-bold">New creative story</h2>
        <p className="mt-2 mb-6 max-w-prose text-muted">
          The AI looks in Wikipedia, open data and then the web, collects numbers with their sources and makes a figure. It then waits for approval.
          The free AI limit allows {stories} creative stories in any {days} days, and one a day. {admin ? "Moderators who ask for more need your permission." : "You can ask for more, but an admin has to allow it."}
        </p>
        {!aiConfig() && <p className="mb-6 border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-950">No AI model is set up, so prompts will wait until there is one.</p>}
        {/* The key starts the form afresh when another question is chosen below. */}
        <PromptForm key={String(again)} start={prompts.find((p) => String(p.id) === again)?.prompt} days={calendar.map(({ day, free }) => ({ value: day, label: label(day) + (free ? "" : admin ? " (full)" : " (full, needs permission)") }))} />
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold">Next {DAYS_SHOWN / 7} weeks</h2>
        <ol className="grid grid-cols-7 gap-1 text-center text-xs sm:gap-2 sm:text-sm">
          {calendar.map(({ day, free }) => {
            const booked = prompts.find((p) => p.run_on === day && (p.status === "waiting" || p.status === "done"));
            const asks = !booked && asking.find((p) => p.run_on === day);
            const state = booked ? "Booked" : asks ? "Asked for" : free ? "Free" : "Full";
            return (
              <li key={day} title={(booked || asks || undefined)?.prompt}
                className={`flex min-h-14 flex-col justify-center border px-1 ${booked ? "border-ink bg-ink text-white" : asks ? "border-amber-500 bg-amber-50" : state === "Free" ? "border-neutral-400 bg-white" : "border-rule bg-wash text-muted"}`}>
                <time dateTime={day} className="font-semibold">{new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</time>
                <span>{state}</span>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 text-xs text-muted">Full means a story on that day would go over the limit. Days are in UTC.</p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold">Waiting for the AI</h2>
        {!waiting.length && <p className="text-muted">No prompts are waiting.</p>}
        <ul className="flex flex-col gap-4">
          {waiting.map((p) => {
            const canEdit = p.attempts === 0 && (admin || (p.is_own && !p.allowed));
            // Admins may also take another waiting prompt's day; the two then swap.
            const swaps = user.role === "admin" ? waiting.filter((o) => o.id !== p.id && o.attempts === 0 && o.run_on >= today).map((o) => o.run_on) : [];
            const choices = [...new Set([p.run_on, ...open, ...swaps])].sort();
            return (
              <li key={p.id} className="border border-neutral-400 p-4 sm:p-5">
                <p className="font-serif text-lg leading-snug font-semibold">{p.prompt}</p>
                <p className="mt-1 text-sm text-muted">
                  {p.held ? "Today's free AI share is nearly used up, so it waits until there is room" : p.run_on <= today ? "The AI answers it on its next run, usually within 6 hours" : longDate(p.run_on)}, asked by {p.asked_by ?? "a former moderator"}{p.allowed && ". Allowed by an admin"}
                </p>
                {p.error && <p className="mt-2 text-sm text-amber-950">The first try didn&apos;t work: {reason(p.error)} It will try once more tomorrow.</p>}
                {!canEdit && p.is_own && p.attempts === 0 && <CancelQuestion id={p.id} />}
                {canEdit && (
                  <details className="mt-3 border-t border-rule text-sm">
                    <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Change or cancel</summary>
                    <div className="py-3">
                      <PromptForm key={`${p.prompt}|${p.run_on}`} prompt={{ id: p.id, text: p.prompt, day: p.run_on }}
                        days={choices.map((d) => ({ value: d, label: label(d) + (swaps.includes(d) ? " (swap)" : "") }))} />
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {past.length > 0 && (
        <section>
          <h2 className="mb-4 text-2xl font-bold">Earlier prompts</h2>
          <ul>
            {past.map((p) => (
              <li key={p.id} className="border-t border-rule py-3 text-sm">
                <p className="font-medium">{p.prompt}</p>
                <p className="mt-1 text-muted">
                  {longDate(p.run_on)}, asked by {p.asked_by ?? "a former moderator"}.{" "}
                  {p.status === "refused" ? <span className="text-red-800">An admin said no{p.error ? `: ${p.error}` : "."}</span> : p.status === "failed"
                    ? <><span className="text-red-800">The AI couldn&apos;t answer it: {reason(p.error)}</span> <Link href={`/moderate/prompts?again=${p.id}#ask`} className="link">Ask it again</Link></>
                    : <Outcome prompt={p} />}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** For a question its writer can no longer change. */
const CancelQuestion = ({ id }: { id: number }) => (
  <form action={async (form: FormData) => { "use server"; await savePrompt({}, form); }} className="mt-3">
    <input type="hidden" name="id" value={id} /><input type="hidden" name="do" value="cancel" />
    <button className="btn-quiet">Cancel question</button>
  </form>
);

/** A service's own error text means nothing to a moderator. */
const reason = (error: string | null) => (/^HTTP \d|limit is used up|can't be reached/.test(error ?? "") ? "the AI service wasn't working. Your question is fine." : error);

function Outcome({ prompt: p }: { prompt: Prompt }) {
  if (p.story_status === "published") return <Link href={`/story/${p.story_id}`} className="link">{p.story_title}</Link>;
  if (p.story_status === "pending_review") return <Link href="/moderate" className="link">Waiting for review</Link>;
  return <>{p.story_status === "changes_requested" ? "Being fixed by the AI" : "Not published"}</>;
}
