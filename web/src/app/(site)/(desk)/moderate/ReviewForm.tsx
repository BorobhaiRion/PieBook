"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { reviewStory, type ReviewState } from "./actions";
import { useReviewDesk } from "./ReviewDesk";

const LABEL = { publish: "Approve and publish", changes: "Send back", reject: "Reject" };
type Decision = keyof typeof LABEL;

/** Common reasons, as sentences the writer (or the AI) can act on. The moderator can edit them before sending. */
const REASONS: { label: string; text: string }[] = [
  { label: "Number not in source", text: "A number in the figure is not in the source. Please check each one and use only numbers the source gives." },
  { label: "Headline and figure differ", text: "The headline says something the figure does not show. Please make them match." },
  { label: "Wrong kind of figure", text: "This kind of figure does not suit the data. Please choose one that makes the comparison easier to see." },
  { label: "Unit or date missing", text: "Please say what is measured, in which unit, and for which date or period." },
  { label: "Not comparable", text: "The figure compares things that were not measured in the same way. Please compare only like with like." },
  { label: "Weak source", text: "The source is not strong enough. Please link to where the numbers were first published." },
  { label: "Already covered", text: "We already have a story about this." },
];

/** Approve at once, or open a small panel to say why not. `sticky` keeps the buttons in view on long stories. */
export default function ReviewForm({ kind = "story", id, revision, title = "", decisions, labels, sticky }: {
  kind?: "story" | "column";
  id: number;
  revision?: number;
  title?: string;
  decisions: Decision[];
  labels?: Partial<Record<Decision, string>>;
  sticky?: boolean;
}) {
  const desk = useReviewDesk();
  const box = useRef<HTMLTextAreaElement>(null);
  const [state, action, pending] = useActionState<ReviewState, FormData>(async (previous, form) => {
    const next = await reviewStory(previous, form);
    // Said by the desk, because this form is gone once the next story shows.
    if (next.done) desk?.decided({ id, revision, title, message: next.done, published: form.get("decision") === "publish" });
    return next;
  }, {});
  // Controlled, so feedback isn't lost when the server refuses it.
  const [feedback, setFeedback] = useState("");
  const [saying, setSaying] = useState<"changes" | "reject" | null>(null);
  // Not on phones, where the keyboard would cover the reasons.
  const type = () => { if (matchMedia("(pointer: fine)").matches) box.current?.focus(); };
  useEffect(() => {
    if (!saying) return;
    type();
    // The open panel is taller. Near the top of a story its buttons would end up below the screen.
    const hidden = (box.current?.form?.getBoundingClientRect().bottom ?? 0) - innerHeight;
    if (hidden > 0) scrollBy(0, hidden);
  }, [saying]);
  if (state.done) return <p role="status" className="text-sm font-semibold text-green-800">{state.done}</p>;

  const name = (d: Decision) => labels?.[d] ?? LABEL[d];
  const short = feedback.trim().length < 10;
  const add = (text: string) => {
    setFeedback((f) => (f.includes(text) ? f : `${f.trimEnd()}${f.trim() ? "\n" : ""}${text}`));
    type();
  };

  return (
    <form action={action} className={sticky ? "sticky bottom-0 z-30 -mx-5 max-h-[85dvh] overflow-y-auto border-t-2 border-ink bg-white px-5 py-3 sm:mx-0 sm:px-0" : "flex flex-col gap-3"}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      {revision && <input type="hidden" name="revision" value={revision} />}

      {saying && (
        <div className="mb-3 flex flex-col gap-3">
          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-semibold">What is wrong? Choose any that fit, then change the words as you like.</legend>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 py-0.5 whitespace-nowrap [scrollbar-width:none] sm:flex-wrap">
              {REASONS.map((r) => (
                <button key={r.label} type="button" aria-pressed={feedback.includes(r.text)}
                  onClick={() => (feedback.includes(r.text) ? setFeedback((f) => f.replace(r.text, "").replace(/\n{2,}/g, "\n").trim()) : add(r.text))}
                  className={`min-h-10 cursor-pointer rounded-sm border px-3 text-sm transition-colors ${feedback.includes(r.text) ? "border-ink bg-ink text-white" : "border-neutral-400 hover:border-ink hover:bg-wash"}`}>
                  {r.label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Feedback for the writer
            <textarea ref={box} name="feedback" required minLength={10} maxLength={4000} rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)}
              placeholder="What is wrong, and what should change?" className="field" />
          </label>
          {saying === "reject" && <p className="text-sm text-red-800">This can&apos;t be undone. The writer sees your feedback, but can&apos;t resubmit this {kind}.</p>}
        </div>
      )}
      {state.error && <p role="alert" className="mb-3 text-sm text-red-700">{state.error}</p>}

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        {saying ? (
          <>
            <button name="decision" value={saying} disabled={pending || short} className={saying === "reject" ? "btn-danger" : "btn"}>{pending ? "Sending…" : name(saying)}</button>
            <button type="button" disabled={pending} onClick={() => setSaying(null)} className="btn-quiet">Go back</button>
            {short && <span className="text-sm text-muted">Say why in at least 10 characters.</span>}
          </>
        ) : decisions.map((d) => d === "publish"
          ? <button key={d} data-key="a" name="decision" value={d} disabled={pending} className="btn">{pending ? "Publishing…" : labels?.publish ?? <>Approve<span className="max-sm:sr-only">&nbsp;and publish</span></>}</button>
          : <button key={d} type="button" data-key={d === "changes" ? "b" : "r"} disabled={pending} onClick={() => setSaying(d)} className={d === "reject" ? "btn-danger-quiet" : "btn-quiet"}>{name(d)}</button>)}
      </div>
    </form>
  );
}
