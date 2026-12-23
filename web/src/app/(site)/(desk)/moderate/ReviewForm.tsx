"use client";

import { useActionState, useState } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import { reviewStory, type ReviewState } from "./actions";

const LABEL = { publish: "Approve and publish", changes: "Send back with feedback", reject: "Reject" };
type Decision = keyof typeof LABEL;

export default function ReviewForm({ kind = "story", id, revision, decisions, labels }: {
  kind?: "story" | "column";
  id: number;
  revision?: number;
  decisions: Decision[];
  labels?: Partial<Record<Decision, string>>;
}) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(reviewStory, {});
  // Controlled, so feedback isn't lost when the server refuses it.
  const [feedback, setFeedback] = useState("");
  if (state.done) return <p role="status" className="text-sm font-semibold text-green-800">{state.done}</p>;

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      {revision && <input type="hidden" name="revision" value={revision} />}
      <label className="flex flex-col gap-1 text-sm font-medium">
        Feedback for the writer
        <textarea name="feedback" rows={3} maxLength={4000} value={feedback} onChange={(e) => setFeedback(e.target.value)}
          placeholder="What is wrong, and what should change?" className="field" />
        <span className="text-xs font-normal text-muted">
          The writer sees this. Write at least 10 characters{decisions.includes("publish") && ", unless you approve"}.
        </span>
      </label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex flex-wrap gap-3">
        {decisions.map((d) => {
          const label = labels?.[d] ?? LABEL[d];
          const disabled = pending || (d !== "publish" && feedback.trim().length < 10);
          return d === "reject" ? (
            <ConfirmButton key={d} name="decision" value={d} disabled={disabled} danger className="btn-danger-quiet"
              title={label === LABEL.reject ? `Reject this ${kind}?` : `${label}?`} body={`This can't be undone. The writer sees your feedback, but can't resubmit this ${kind}.${decisions.includes("changes") ? " To let them fix it, go back and ask for changes instead." : ""}`} confirm={label}>
              {label}
            </ConfirmButton>
          ) : (
            <button key={d} name="decision" value={d} disabled={disabled} className={d === "publish" ? "btn" : "btn-quiet"}>{label}</button>
          );
        })}
      </div>
    </form>
  );
}
