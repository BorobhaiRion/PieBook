import "server-only";
import { createAdminClient } from "./supabase/admin";

/**
 * Any model behind an OpenAI-compatible /chat/completions endpoint, which is what
 * most open-source model hosts and self-hosted servers offer. Off until configured.
 */
export function aiConfig() {
  const { AI_BASE_URL, AI_MODEL, AI_API_KEY, AI_MONTHLY_TOKEN_LIMIT } = process.env;
  if (!AI_BASE_URL || !AI_MODEL) return null;
  return {
    url: `${AI_BASE_URL.replace(/\/+$/, "")}/chat/completions`,
    model: AI_MODEL,
    key: AI_API_KEY,
    // A typo in the setting must not mean "no limit".
    monthlyTokens: Number(AI_MONTHLY_TOKEN_LIMIT?.replace(/[_,\s]/g, "")) || 1_000_000,
  };
}

/** Sends one prompt and returns the parsed JSON object. Throws on any problem. */
export async function askJson(purpose: string, system: string, user: string): Promise<unknown> {
  const cfg = aiConfig();
  const db = createAdminClient();
  if (!cfg || !db) throw new Error("AI is not configured");

  const { data: used, error } = await db.rpc("ai_tokens_this_month");
  if (error) throw new Error(`Could not read AI usage: ${error.message}`);
  if (Number(used) >= cfg.monthlyTokens) throw new Error("Monthly AI token limit reached");

  const send = () => fetch(cfg.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cfg.key && { authorization: `Bearer ${cfg.key}` }),
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: 2000,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  });
  let res = await send();
  // Free plans limit tokens per minute. Wait once if it is short; otherwise the moderator checks by hand.
  const wait = Number(res.headers.get("retry-after"));
  if (res.status === 429 && wait > 0 && wait <= 20) {
    await new Promise((r) => setTimeout(r, wait * 1000 + 500));
    res = await send();
  }
  if (!res.ok) throw new Error(`AI host answered ${res.status}`);
  const body = await res.json();

  await db.from("ai_usage").insert({
    purpose,
    model: cfg.model,
    // Hosts that omit usage are charged a rough estimate so the limit still works.
    input_tokens: body.usage?.prompt_tokens ?? Math.ceil((system.length + user.length) / 3),
    output_tokens: body.usage?.completion_tokens ?? 2000,
  });

  const text: string = body.choices?.[0]?.message?.content ?? "";
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  if (!json) throw new Error("AI returned no JSON");
  return JSON.parse(json);
}
