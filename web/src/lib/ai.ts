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

type Host = { url: string; model: string; key?: string };

/** Optional second host, for when the first is out of its free share. */
function backupHost(): Host | null {
  const { AI_BACKUP_BASE_URL, AI_BACKUP_MODEL, AI_BACKUP_API_KEY } = process.env;
  if (!AI_BACKUP_BASE_URL || !AI_BACKUP_MODEL) return null;
  return { url: `${AI_BACKUP_BASE_URL.replace(/\/+$/, "")}/chat/completions`, model: AI_BACKUP_MODEL, key: AI_BACKUP_API_KEY };
}

/** Sends one prompt and returns the parsed JSON object. Throws on any problem. */
export async function askJson(purpose: string, system: string, user: string): Promise<unknown> {
  const cfg = aiConfig();
  const db = createAdminClient();
  if (!cfg || !db) throw new Error("AI is not configured");

  const { data: used, error } = await db.rpc("ai_tokens_this_month");
  if (error) throw new Error(`Could not read AI usage: ${error.message}`);
  if (Number(used) >= cfg.monthlyTokens) throw new Error("Monthly AI token limit reached");

  const send = (host: Host, jsonSetting = true) => fetch(host.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(host.key && { authorization: `Bearer ${host.key}` }),
    },
    body: JSON.stringify({
      model: host.model,
      max_tokens: 2000,
      temperature: 0,
      ...(jsonSetting && { response_format: { type: "json_object" } }),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(backup ? 25_000 : 45_000),
  });
  const backup = backupHost();
  let asked: Host = cfg;
  let res = await send(cfg).catch((e) => { if (!backup) throw e; return null; });
  // Free plans limit tokens per minute. Wait once if it is short; otherwise the moderator checks by hand.
  const wait = Number(res?.headers.get("retry-after"));
  if (res?.status === 429 && !backup && wait > 0 && wait <= 20) {
    await new Promise((r) => setTimeout(r, wait * 1000 + 500));
    res = await send(cfg);
  }
  // Out of its free share, or not answering: ask the second host. Not every host has a JSON setting.
  if (backup && (!res || res.status === 429 || res.status >= 500 || res.status === 401 || res.status === 403)) {
    asked = backup;
    res = await send(backup, false);
  }
  if (!res) throw new Error("AI host did not answer");
  if (!res.ok) throw new Error(`AI host answered ${res.status}`);
  const body = await res.json();

  await db.from("ai_usage").insert({
    purpose,
    model: asked.model,
    // Hosts that omit usage are charged a rough estimate so the limit still works.
    input_tokens: body.usage?.prompt_tokens ?? Math.ceil((system.length + user.length) / 3),
    output_tokens: body.usage?.completion_tokens ?? 2000,
  });

  const text: string = body.choices?.[0]?.message?.content ?? "";
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  if (!json) throw new Error("AI returned no JSON");
  return JSON.parse(json);
}
