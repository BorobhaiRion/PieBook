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
  /** Who approved it: World Bank-style official data, the AI check, or a human editor. */
  checked_by: "official-data" | "ai" | "editor" | null;
  figure: Figure | null;
  /** True for built-in demo content that is not real news. */
  is_sample?: boolean;
};
