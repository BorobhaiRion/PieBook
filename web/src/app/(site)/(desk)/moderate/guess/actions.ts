"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { longDate } from "@/lib/dates";
import { sliderProblem, tellsAnswer } from "@/lib/guess";
import { fairGame } from "@/lib/quiz";
import { getStory } from "@/lib/stories";
import { createClient } from "@/lib/supabase/server";

export type GuessState = { error?: string; done?: string };
const number = (form: FormData, name: string) => { const text = String(form.get(name) ?? "").trim(); return text ? Number(text.replace("−", "-")) : NaN; };

/** Saves a question. The database checks again who is asking, that the day is free and that the figure shows the answer. */
export async function saveGuess(_: GuessState, form: FormData): Promise<GuessState> {
  await requireStaff();
  const story = number(form, "story"), answer = number(form, "answer"), day = String(form.get("day") ?? ""), question = String(form.get("question") ?? "").trim();
  const slider = { low: number(form, "low"), high: number(form, "high"), step: number(form, "step") };
  if (!Number.isSafeInteger(story) || !Number.isFinite(answer)) return { error: "Choose a story and its number." };
  if (question.length < 15 || question.length > 140) return { error: "Write the question in 15 to 140 characters." };
  if (tellsAnswer(question, answer)) return { error: "The question has the answer in it." };
  const problem = sliderProblem(slider, answer);
  if (problem) return { error: problem };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Choose a day." };
  const about = await getStory(story);
  if (!about || !fairGame(about)) return { error: "This story can't be a game. War, deaths, disease and disasters never are." };

  const { error } = await (await createClient()).rpc("save_guess", {
    p_story: story, p_question: question, p_answer: answer, p_low: slider.low, p_high: slider.high, p_step: slider.step, p_unit: String(form.get("unit") ?? "").trim().slice(0, 24), p_day: day,
  });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { done: `Saved for ${longDate(day)}.` };
}

export async function removeGuess(form: FormData): Promise<void> {
  await requireStaff();
  const { error } = await (await createClient()).rpc("remove_guess", { p_id: number(form, "id") });
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}
