// Checks the live Supabase project in web/.env.live: it works, and strangers can't do harm.
// Prints no keys. Its only write is one worker record, which it removes again.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../web/.env.live");
const env = Object.fromEntries(readFileSync(file, "utf8").split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: secret } = env;

let failed = false;
const check = (ok, what, detail = "") => { console.log(ok ? "ok  " : "FAIL", what, ok ? "" : detail); failed ||= !ok; };

const role = (key) => { try { return JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role; } catch { return null; } };
check(/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url ?? ""), "project address", "expected https://something.supabase.co with nothing after it");
check(/^sb_publishable_/.test(anon) || role(anon ?? "") === "anon", "public key", "this is not the publishable or anon key");
check(/^sb_secret_/.test(secret) || role(secret ?? "") === "service_role", "secret key", "this is not the secret or service_role key");
if (failed) process.exit(1);

async function call(key, method, where, body, headers = {}) {
  const res = await fetch(url + where, { method, headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json, note: `${res.status} ${text.slice(0, 200)}` };
}
const refused = (r) => [401, 403, 404].includes(r.status);

// What the site needs
let r = await call(anon, "GET", "/rest/v1/sources?select=name");
check(r.status === 200 && r.body.length >= 21, "visitors can read sources", r.note);
check(r.status === 200 && r.body.some((s) => s.name === "Epoch AI"), "the newest trusted sources are there", `${r.note} (has 0013_open_data_sources.sql been run?)`);
r = await call(anon, "GET", "/rest/v1/stories?select=id,title,score,topic,checked_by,sources(name),profiles!stories_author_id_fkey(display_name,role),figures(id,kind,chart_spec,data)&status=eq.published&limit=5");
check(r.status === 200, "visitors can read published stories", r.note);
r = await call(anon, "POST", "/rest/v1/rpc/search_stories", { p_query: "inflation" });
check(r.status === 200, "search works", r.note);
r = await call(anon, "GET", "/rest/v1/headlines?select=id&limit=1");
check(r.status === 200, "visitors can read headlines", r.note);

r = await call(anon, "POST", "/rest/v1/rpc/archived_stories", { p_limit: 1 });
check(r.status === 200, "the archive works", `${r.note} (has 0011_archive_columns_readers.sql been run?)`);
r = await call(anon, "POST", "/rest/v1/rpc/published_columns", { p_limit: 1 });
check(r.status === 200, "visitors can read columns", r.note);
r = await call(anon, "POST", "/rest/v1/rpc/writer_addresses", {});
check(r.status === 200, "writers have pages", `${r.note} (has 0012_profiles.sql been run?)`);

r = await call(anon, "POST", "/rest/v1/rpc/past_guesses", {});
check(r.status === 200, "readers can guess the number", `${r.note} (has 0017_guesses_and_readers.sql been run?)`);

r = await call(secret, "POST", "/rest/v1/rpc/creative_fits_now", {});
check(r.status === 200, "the AI's free allowance is watched", `${r.note} (has 0018_ask_permission.sql been run?)`);

// What strangers must not do
r = await call(anon, "GET", "/rest/v1/profiles?select=role&role=eq.reader&limit=1");
check(r.status === 200 && r.body.length === 0, "strangers can't list readers", `${r.note} (has 0014_review_fixes.sql been run?)`);
for (const [what, method, where, body] of [
  ["read moderators' notes", "GET", "/rest/v1/stories?select=review_note"], ["read source excerpts", "GET", "/rest/v1/stories?select=source_excerpt"],
  ["read votes", "GET", "/rest/v1/votes?select=user_id"], ["read reporter applications", "GET", "/rest/v1/reporter_applications?select=full_name"],
  ["read review decisions", "GET", "/rest/v1/reviews?select=feedback"], ["read worker records", "GET", "/rest/v1/pipeline_runs?select=id"],
  ["write stories", "POST", "/rest/v1/stories", {}], ["add trusted sources", "POST", "/rest/v1/sources", {}], ["make themselves admin", "PATCH", "/rest/v1/profiles?id=eq.00000000-0000-0000-0000-000000000000", { role: "admin" }],
  ["open the moderation queue", "POST", "/rest/v1/rpc/review_queue", {}], ["change roles", "POST", "/rest/v1/rpc/set_user_role", { target: "00000000-0000-0000-0000-000000000000", new_role: "admin" }],
  ["submit as the AI", "POST", "/rest/v1/rpc/submit_ai_story", { p_url: "x", p_title: "x", p_summary: "x", p_excerpt: "x", p_kind: "comparison", p_spec: {}, p_data: [] }],
  ["see who follows whom", "GET", "/rest/v1/follows?select=user_id"], ["rename the AI", "POST", "/rest/v1/rpc/save_ai_page", { p_name: "x", p_handle: "x", p_bio: "", p_show_model: true, p_show_provider: true }],
  ["read visitor counts", "POST", "/rest/v1/rpc/reader_stats", {}], ["read visitor totals", "GET", "/rest/v1/page_views?select=views"],
  ["let their own questions through", "POST", "/rest/v1/rpc/decide_creative", { p_id: 1, p_allow: true }],
  ["read a guess's answer", "GET", "/rest/v1/guesses?select=answer"], ["see the list of questions", "POST", "/rest/v1/rpc/guess_list", {}], ["read the number of readers", "POST", "/rest/v1/rpc/monthly_readers", {}],
  ["send in a column", "POST", "/rest/v1/rpc/submit_column", { p_title: "x", p_body: "x", p_url: "x", p_kind: "comparison", p_spec: {}, p_data: [] }], ["invite writers", "POST", "/rest/v1/rpc/set_columnist", { p_user: "00000000-0000-0000-0000-000000000000", p_on: true }],
  ["read the AI's to-do list", "POST", "/rest/v1/rpc/ai_revision_queue", {}],
]) { r = await call(anon, method, where, body); check(refused(r), `strangers can't ${what}`, r.note); }

// What the worker needs
r = await call(secret, "POST", "/rest/v1/rpc/ai_tokens_this_month", {});
check(r.status === 200, "worker can read AI usage", r.note);
r = await call(secret, "POST", "/rest/v1/pipeline_runs", { kind: "headlines" }, { prefer: "return=representation" });
check(r.status === 201, "worker can save records", r.note);
if (r.status === 201) check((await call(secret, "DELETE", `/rest/v1/pipeline_runs?id=eq.${r.body[0].id}`)).status < 300, "test record removed");
r = await call(secret, "GET", "/rest/v1/profiles?select=display_name,role");
check(r.status === 200 && r.body.some((p) => p.role === "ai_reporter"), "the PieBook AI account exists", r.note);

r = await call(anon, "GET", "/auth/v1/settings");
check(r.status === 200 && r.body.external?.email, "email sign-in is on", r.note);
if (r.status === 200) console.log(`info  new sign-ups: ${r.body.disable_signup ? "off" : "on"}, email confirmation: ${r.body.mailer_autoconfirm ? "off" : "on"}`);
process.exit(failed ? 1 : 0);
