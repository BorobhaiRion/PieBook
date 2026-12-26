"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { buildFigure, CHARTS, parseRows, type BuiltFigure, type ChartType } from "@/lib/figure";
import { isPlainLink } from "@/lib/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { checkColumnNumbers } from "@/lib/verify";

export type WriteState = { error?: string; sent?: boolean };

/** Sends a column to the moderators. The database checks the invitation and the weekly limit. */
export async function submitColumn(_: WriteState, form: FormData): Promise<WriteState> {
  await requireUser("/write");
  const text = (k: string) => String(form.get(k) ?? "").trim();
  const title = text("title"), body = text("body").replace(/\r\n/g, "\n"), url = text("url"), chart = text("chart") as ChartType | "auto";
  const plain = text("type") === "text";
  if (title.length < 8 || title.length > 200) return { error: "The title should be 8 to 200 characters." };
  if (body.length < 300 || body.length > 12000) return { error: `The column should be 300 to 12,000 characters. It has ${body.length.toLocaleString("en-GB")}.` };
  if (!(plain && !url) && !isPlainLink(url)) return { error: plain ? "Enter the full link to your source, or leave it empty." : "Enter the full link to the source of your figure." };
  if (!plain && chart !== "auto" && !CHARTS.includes(chart)) return { error: "Choose a figure type." };

  let figure: BuiltFigure | null = null;
  try {
    if (!plain) figure = buildFigure(chart, parseRows(text("rows"), chart), text("x_title"), text("y_title"));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Check your data." };
  }

  const fixing = text("column_id") ? Number(text("column_id")) : null;
  if (fixing !== null && !Number.isSafeInteger(fixing)) return { error: "This column can't be found." };
  const { data: id, error } = await (await createClient()).rpc("submit_column", {
    p_title: title, p_body: body, p_url: url || null, p_kind: figure?.kind ?? null, p_spec: figure?.chart_spec ?? null, p_data: figure?.data ?? null,
    p_prediction: figure?.is_prediction ?? false, p_column: fixing,
  });
  // 23502: the database still wants a figure for every column.
  if (error) return { error: plain && error.code === "23502" ? "Columns in plain text need the newest database update, 0019. Please tell an admin." : error.message };
  // Columns are never sent to the AI. This only looks for the figure's numbers on its source page.
  if (figure) await createAdminClient()?.rpc("record_column_check", { p_column: id, p_note: await checkColumnNumbers(url, figure) });

  revalidatePath("/moderate/columns");
  revalidatePath("/account/work");
  // The edit page stops existing once the column is back with the moderators.
  if (fixing) redirect("/account/work?resubmitted=1");
  return { sent: true };
}
