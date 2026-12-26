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
  /** The address of the writer's page: /by/<handle>. Null until the database has pages. */
  author_handle: string | null;
  published_at: string;
  /** Columns only: goes up with each correction. */
  revision?: number;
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

/** Someone's public page, as one reader sees it. */
export type WriterPage = Writer & {
  followers: number;
  following: boolean;
  is_me: boolean;
  is_ai: boolean;
  is_reporter: boolean;
  is_columnist: boolean;
  stories: number;
  columns: number;
  /** What the AI runs on. An admin can hide either part. */
  models: { model: string | null; provider: string | null }[];
};

/** A longer piece by an invited writer: around one figure, or in plain text. */
export type Column = {
  id: number;
  title: string;
  /** The opening words, for lists and link previews. */
  intro: string;
  /** Left out in lists. */
  body: string | null;
  /** Always there with a figure. */
  source_url: string | null;
  published_at: string;
  /** Goes up with each correction. Missing until 0014 has run. */
  revision?: number;
  /** Null for a column in plain text. */
  figure: Figure | null;
  writer: Writer;
};
