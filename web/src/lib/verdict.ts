export type Verdict = { verifier: string; passed: boolean; reasons: string };
export type Findings = {
  /** Where the text the figure was compared with came from. "passage": pasted by the reporter, because the page couldn't be read. */
  from: "page" | "passage" | null;
  /** Numbers in the figure that the text doesn't have. */
  missing: number[];
  /** Numbers in the title or summary that are in neither. */
  stray: number[];
  /** Null when no AI model is set up. */
  ai: { model: string; passed: boolean; reasons: string } | null;
};

/** Puts what the software found and what the AI said into one note for the moderator. It passes only when both agree, against the page itself. */
export function verdict({ from, missing, stray, ai }: Findings): Verdict {
  const notes = [
    from === "passage" && "The source page could not be read, so the passage the reporter pasted was used.",
    !from && "The source page could not be read automatically. Compare the numbers with it yourself.",
    from && missing.length > 0 && `Not found word for word in the source: ${missing.slice(0, 10).join(", ")}.`,
    from && stray.length > 0 && `The title or summary has numbers that are not in the source: ${stray.slice(0, 10).join(", ")}.`,
    from && !missing.length && !stray.length && !ai && "Every number appears in the source.",
    ai ? `AI check: ${ai.reasons}` : "No AI model is set up, so the wording was not compared.",
  ];
  return {
    verifier: ai?.model ?? "number-check",
    passed: from === "page" && !missing.length && !stray.length && !!ai?.passed,
    reasons: notes.filter(Boolean).join(" ").slice(0, 1000),
  };
}
