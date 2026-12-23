import type { Metadata } from "next";
import { Suspense } from "react";
import Chart from "@/components/Chart";
import { NotConfigured } from "@/components/NotConfigured";
import { aiConfig } from "@/lib/ai";
import { requireStaff } from "@/lib/auth";
import { newsTime } from "@/lib/dates";
import { figureMeasure } from "@/lib/figure-text";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Figure } from "@/lib/types";
import ReviewDesk from "./ReviewDesk";
import ReviewForm from "./ReviewForm";

export const metadata: Metadata = { title: "Moderation" };

type Item = Omit<Figure, "id"> & {
  id: number;
  title: string;
  summary: string;
  topic: string;
  source_url: string;
  source_trusted: boolean;
  source_excerpt: string | null;
  author_name: string;
  by_ai: boolean;
  is_own: boolean;
  created_at: string;
  revision: number;
  feedback: string | null;
  previous: { title: string; summary: string; topic: string; source_url: string; data: Figure["data"] } | null;
  ai_error: string | null;
  check_passed: boolean | null;
  check_reasons: string | null;
  prompt: string | null;
  requested_by: string | null;
  sources: { url: string; label: string; quote: string }[] | null;
};

export default function ModeratePage({ searchParams }: PageProps<"/moderate">) {
  if (!supabaseConfigured) return <NotConfigured what="Moderation tools" />;
  return (
    <Suspense fallback={<p role="status" className="text-muted">Loading stories…</p>}>
      <Portal searchParams={searchParams} />
    </Suspense>
  );
}

async function Portal({ searchParams }: Pick<PageProps<"/moderate">, "searchParams">) {
  const user = await requireStaff();
  const query = await searchParams;
  const sentBack = query.tab === "sent-back";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("review_queue", { p_status: sentBack ? "changes_requested" : "pending_review" });
  if (error) throw new Error(error.message);
  const items = data as Item[];
  // Once a story is decided it leaves the pile, and the address still names it. The one after it is next, so skipped ones wait their turn.
  const asked = Number(query.story);
  const story = items.find((s) => s.id === asked) ?? items.find((s) => s.id > asked) ?? items[0];

  return (
    <>
      <h1 className="mb-2 text-4xl font-bold">{sentBack ? "Being fixed" : "Review"}</h1>
      <p className="mb-7 max-w-prose text-muted">{sentBack ? "Stories your team sent back. They return to Review once their writer has changed them." : "Nothing goes live until a moderator approves it. The oldest story comes first."}</p>
      <ReviewDesk key={String(sentBack)} user={user.id} pie={!sentBack} current={story?.id ?? null} base={sentBack ? "/moderate?tab=sent-back&story=" : "/moderate?story="}
        queue={items.map((s) => ({ id: s.id, title: s.title, topic: s.topic, writer: s.author_name }))}>
        {story && <Submission key={`${story.id}-${story.revision}`} story={story} sentBack={sentBack} locked={story.is_own && user.role !== "admin"} />}
      </ReviewDesk>
      {sentBack && !story && <p className="text-muted">No stories are being fixed.</p>}
    </>
  );
}

function Submission({ story: s, sentBack, locked }: { story: Item; sentBack: boolean; locked: boolean }) {
  return (
    <article className="panel grid gap-x-10 gap-y-6 md:grid-cols-2">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-brand">{s.topic}</p>
        <h2 className="mt-1 text-2xl leading-snug font-bold">{s.title}</h2>
        <p className="mt-1.5 text-sm text-muted">
          {s.author_name}{s.by_ai && " (AI)"}, {newsTime(s.created_at)}
          {s.revision > 1 && `, version ${s.revision}`}
        </p>
        <p className="mt-3 leading-relaxed">{s.summary}</p>
        {s.prompt && (
          <p className="mt-4 border-l-4 border-brand bg-wash px-4 py-3 text-sm">
            <span className="block font-semibold">Prompt from {s.requested_by ?? "a former moderator"}</span>
            {s.prompt}
          </p>
        )}
        {s.sources ? <Evidence sources={s.sources} /> : <>
        <p className="mt-3 text-sm break-words">
          <a href={s.source_url} target="_blank" rel="noopener noreferrer nofollow" className="link">{s.source_url}</a>
        </p>
        </>}
        <Checks story={s} />
        {s.source_excerpt && !s.sources && (
          <details className="mt-4 border-y border-rule text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Text from the source</summary>
            <blockquote className="max-h-60 overflow-y-auto pb-3 whitespace-pre-wrap">{s.source_excerpt}</blockquote>
          </details>
        )}
      </div>

      <div className="min-w-0">
        <p className="mb-2 flex justify-between gap-4 text-sm font-semibold">
          {figureMeasure(s)}
          {s.is_prediction && <span className="text-forecast">Includes a forecast</span>}
        </p>
        <Chart figure={s} height={240} label={s.title} />
        <Data title="Data in this figure" data={s.data} />
        {s.previous && !sentBack && s.revision > 1 && (
          <details className="border-b border-rule text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">What it said before</summary>
            <div className="flex flex-col gap-2 pb-3">
              <p className="font-serif text-lg leading-snug font-semibold">{s.previous.title}</p>
              <p>{s.previous.summary}</p>
              <p className="text-muted">{s.previous.topic}, <span className="break-words">{s.previous.source_url}</span></p>
              <pre className="max-h-40 overflow-auto text-xs">{rowsText(s.previous.data)}</pre>
            </div>
          </details>
        )}
      </div>

      <div className="flex flex-col gap-4 empty:hidden md:col-span-2">
        {s.feedback && (
          <p className="text-sm whitespace-pre-wrap"><span className="font-semibold">{sentBack ? "Feedback sent:" : "Your team asked for:"}</span> {s.feedback}</p>
        )}
        {sentBack && <Turn story={s} />}
        {!sentBack && s.ai_error && (
          <p className="text-sm text-amber-950"><span className="font-semibold">The AI couldn&apos;t fix this:</span> {s.ai_error}</p>
        )}
        {locked && <p className="bg-wash p-4 text-sm">This is your own story or prompt, so another moderator has to review it.</p>}
      </div>
      {!locked && (
        <div className="contents *:md:col-span-2">
          <ReviewForm sticky id={s.id} title={s.title} revision={s.revision} decisions={sentBack ? ["publish", "reject"] : ["publish", "changes", "reject"]} labels={sentBack ? { publish: "Publish as it is" } : undefined} />
        </div>
      )}
    </article>
  );
}

/** What is already known, and what only a person can judge. */
function Checks({ story: s }: { story: Item }) {
  const checks: { state: "ok" | "look" | "you"; title: string; text?: string | null }[] = [
    // Creative stories have many sources, each listed above with its sentence.
    ...(s.sources ? [] : [s.source_trusted ? { state: "ok" as const, title: "Trusted source" } : { state: "look" as const, title: "Source is not on the trusted list", text: "Check it with extra care." }]),
    ...(s.check_reasons ? [{ state: s.check_passed ? "ok" as const : "look" as const, title: s.check_passed ? "Automatic check passed" : "Automatic check needs your eyes", text: s.check_reasons }] : []),
    { state: "you", title: "Does the headline say what the figure shows?" },
    { state: "you", title: "Are the things in the figure fair to compare?" },
  ];
  const mark = { ok: ["\u2713", "bg-green-700 text-white", "Passed:"], look: ["!", "bg-amber-400 text-ink", "Look closely:"], you: ["?", "border border-neutral-500", "For you to judge:"] };
  return (
    <section className="mt-5">
      <h3 className="mb-1 text-lg font-bold">Before you decide</h3>
      <ul className="text-sm">
        {checks.map((c) => (
          <li key={c.title} className="flex gap-3 border-t border-rule py-2.5">
            <span aria-hidden className={`mt-px flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${mark[c.state][1]}`}>{mark[c.state][0]}</span>
            <p className="min-w-0 break-words"><span className="sr-only">{mark[c.state][2]} </span><span className="font-medium">{c.title}</span>{c.text && <span className="block text-muted">{c.text}</span>}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A creative story's numbers, each with the sentence it was read in. */
const Evidence = ({ sources }: { sources: NonNullable<Item["sources"]> }) => (
  <div className="mt-4 text-sm">
    <h3 className="text-lg font-bold">Check each number</h3>
    <ul>
      {sources.map((s, i) => (
        <li key={i} className="border-t border-rule py-3">
          <p className="font-semibold">{s.label}</p>
          <blockquote className="mt-1">“{s.quote}”</blockquote>
          <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="link break-all">{s.url}</a>
        </li>
      ))}
    </ul>
  </div>
);

/** Whose move it is while a story is being fixed. */
function Turn({ story: s }: { story: Item }) {
  if (!s.by_ai) return <p className="text-sm text-muted">Waiting for {s.author_name} to resubmit.</p>;
  if (!aiConfig()) {
    return <p className="text-sm text-amber-950">No AI model is set up, so {s.author_name} can&apos;t fix this yet. You can still publish or reject it.</p>;
  }
  return (
    <p className="text-sm text-muted">
      {s.author_name} will fix this on its next run, usually within 6 hours.{s.ai_error && ` Its last try failed: ${s.ai_error}`}
    </p>
  );
}

const rowsText = (data: Figure["data"]) => data.map((d) => Object.values(d).join(", ")).join("\n");

const Data = ({ title, data }: { title: string; data: Figure["data"] }) => (
  <details className="mt-3 border-y border-rule text-sm">
    <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{title}</summary>
    <pre className="max-h-40 overflow-auto pb-3 text-xs">{rowsText(data)}</pre>
  </details>
);
