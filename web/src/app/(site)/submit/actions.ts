"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canReport, requireUser } from "@/lib/auth";
import { buildFigure, CHARTS, parseRows, type ChartType } from "@/lib/figure";
import { isPlainLink } from "@/lib/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { FILING_TOPICS } from "@/lib/topics";
import { verifyStory } from "@/lib/verify";

export type SubmitState = {
  error?: string;
  result?: { reasons: string };
};


export async function submitStory(_: SubmitState, form: FormData): Promise<SubmitState> {
  const user = await requireUser("/submit");
  if (!canReport(user)) return { error: "Only verified reporters can submit stories." };

  const text = (k: string) => String(form.get(k) ?? "").trim();
  const url = text("url");
  const title = text("title");
  const summary = text("summary");
  const chart = text("chart") as ChartType | "auto";

  // The database refuses these too: a backslash or "@" can make a link look like another site.
  if (!isPlainLink(url)) return { error: "Enter the full link to the source." };
  if (title.length < 8 || title.length > 200) return { error: "The title should be 8 to 200 characters." };
  if (summary.length < 20 || summary.length > 2000) return { error: "The summary should be 20 to 2000 characters." };
  const topic = text("topic");
  if (!FILING_TOPICS.some((t) => t.name === topic)) return { error: "Choose a section." };
  if (chart !== "auto" && !CHARTS.includes(chart)) return { error: "Choose a figure type." };

  let figure;
  try {
    figure = buildFigure(chart, parseRows(text("rows"), chart), text("x_title"), text("y_title"));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Check your data." };
  }

  const supabase = await createClient();
  // With a story id, this is a corrected version of one a moderator sent back.
  const fixing = text("story_id") ? Number(text("story_id")) : null;
  if (fixing !== null && !Number.isSafeInteger(fixing)) return { error: "This story can't be found." };
  const { data, error } = await supabase.rpc(fixing ? "resubmit_story" : "submit_story", {
    ...(fixing && { p_story: fixing }),
    p_url: url,
    p_title: title,
    p_summary: summary,
    p_excerpt: text("excerpt"),
    p_kind: figure.kind,
    p_spec: figure.chart_spec,
    p_data: figure.data,
    p_prediction: figure.is_prediction,
    p_topic: topic,
  });
  if (error) return { error: error.message };

  const verdict = await verifyStory({ url, title, summary, excerpt: text("excerpt").slice(0, 8000) }, figure);
  const admin = createAdminClient();
  if (admin) {
    await admin.rpc("record_verification", {
      p_story: fixing ?? data,
      p_verifier: verdict.verifier,
      p_passed: verdict.passed,
      p_reasons: verdict.reasons,
    });
  }

  revalidatePath("/moderate");
  revalidatePath("/account/work");
  // The edit page stops existing once the story is back with the moderators.
  if (fixing) redirect("/account/work?resubmitted=1");
  return { result: { reasons: verdict.reasons } };
}
