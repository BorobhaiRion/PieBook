export type FigureKind =
  | "time_series"
  | "direct_numbers"
  | "forecast"
  | "comparison";

export type Figure = {
  id: number;
  kind: FigureKind;
  /** Vega-Lite spec; `data.values` is filled from `data` at render time. */
  chart_spec: Record<string, unknown>;
  data: Record<string, unknown>[];
  is_prediction: boolean;
};

export type Story = {
  id: number;
  title: string;
  summary: string;
  source_url: string;
  source_name: string;
  author_name: string;
  published_at: string;
  score: number;
  topic: string;
  /** Written by the automated reporter. */
  by_ai: boolean;
  /** How the numbers were checked before a moderator approved the story. "editor": by the moderator alone. */
  checked_by: "official-data" | "ai" | "editor" | null;
  /** Creative stories: the question a moderator asked, and the page behind each number. */
  prompt: string | null;
  sources: { url: string; label: string }[];
  figure: Figure | null;
  /** False once a story has ended: it can be read in the archive, but not voted on. */
  live: boolean;
  /** True for built-in demo content that is not real news. */
  is_sample?: boolean;
};

export type Writer = { handle: string; name: string; bio: string };

/** A longer piece by an invited writer. Always built around one figure. */
export type Column = {
  id: number;
  title: string;
  /** The opening words, for lists and link previews. */
  intro: string;
  /** Left out in lists. */
  body: string | null;
  source_url: string;
  published_at: string;
  figure: Figure;
  writer: Writer;
};
