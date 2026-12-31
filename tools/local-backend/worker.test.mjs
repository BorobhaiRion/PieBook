// Runs the Python worker against the real schema with a stand-in AI host and fixed news.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { asUser } from "./db.mjs";
import { startBackend } from "./server.mjs";

const workerDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../worker");
let be, ai, asked = [], slowDown = [], searches = [];

const DRIVER = `
import json
from datetime import date, datetime, timedelta, timezone
now = datetime.now(timezone.utc)
from piebook import creative, feeds, official, worldbank, pipeline
from piebook.ai import Ai
from piebook.db import Db
from piebook.figure import build_figure
def item(n, title, text, hours=1):
    return {"outlet": "BBC News", "url": f"https://www.bbc.com/news/{n}", "title": title, "published_at": (now - timedelta(hours=hours)).isoformat(), "text": text}
feeds.fetch_feeds = lambda limit=15: ([
    item("good", "Exports climb again", "Exports were 40 in 2021 and 52 in 2022 and 61 in 2023 and 70 in 2024."),
    item("doubt", "Rice harvest shrinks sharply", "Harvest DOUBT was 9 in 2021 and 7 in 2022 and 3 in 2023 and 2 in 2024."),
    item("invented", "Tourism numbers in Peru", "Tourism INVENTED was 9 in 2021 and 7 in 2022 and 3 in 2023 and 2 in 2024."),
    item("stale", "Last week in shipping", "Ships were 40 in 2021 and 52 in 2022 and 61 in 2023 and 70 in 2024.", 60),
    item("plain", "A quiet day in town", "Nothing to count here."),
], [])
feeds.fetch_guardian = lambda hours=66: []
feeds.fetch_global_voices = lambda: []
feeds.fetch_sections = lambda: ([], [])
creative.wikipedia = lambda query: ["https://en.wikipedia.org/wiki/Homicide"]
creative.fetch_text = lambda url: "Mosquitoes kill 760,000 people every year. Snakes kill 100,000 people a year. Dogs kill 59 000 people a year."
first = date.today().year - 15
def made(n, code):
    story = worldbank.make_story(code, [(str(first + i), 15 + 3 * i) for i in range(15)])
    if n % 2:  # every other one with a livelier figure
        story["figure"] = build_figure("stripes", [{"x": str(first + i), "y": 15 + 3 * i} for i in range(15)], "Year", "Amount")
    return story
official.STORIES = [official.Official("World Bank", worldbank.INDICATORS[code][4], lambda n=n, code=code: made(n, code)) for n, code in enumerate(worldbank.INDICATORS)]
official.sport_today = official.hot_today = official.world_today = lambda today: []
db = Db()
print(json.dumps([pipeline.run_headlines(db), pipeline.run_stories(db, Ai(db)), pipeline.run_revisions(db, Ai(db)), pipeline.run_creative(db, Ai(db))]))
`;

const runWorker = (env = {}) => new Promise((resolve, reject) => {
  const p = spawn("python", ["-c", DRIVER], { cwd: workerDir, env: { ...process.env, PYTHONIOENCODING: "utf-8",
    SUPABASE_URL: be.url, SUPABASE_SERVICE_ROLE_KEY: be.serviceKey, AI_BASE_URL: "", AI_MODEL: "", AI_SEARCH_MODEL: "", AI_BACKUP_BASE_URL: "", AI_BACKUP_MODEL: "", ...env } });
  let out = "", err = "";
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
  p.on("exit", (c) => (c ? reject(new Error(err)) : resolve(JSON.parse(out))));
});

before(async () => {
  be = await startBackend();
  ai = createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    if (slowDown.length) { res.writeHead(429, { "retry-after": slowDown.shift() }); return res.end("{}"); }
    const { messages, model, tools } = JSON.parse(body), user = tools ? null : JSON.parse(messages[1].content);
    if (tools) {
      searches.push(model);
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ choices: [{ message: { content: "done", executed_tools: [{ type: "browser_search", search_results: { results: [{ url: "https://ourworldindata.org/deadliest-animals" }] } }] } }], usage: { prompt_tokens: 1300, completion_tokens: 50 } }));
    }
    asked.push({ model, auth: req.headers.authorization });
    const fact = (label, value, quote) => ({ label, value, unit: "deaths per year", quote });
    const answer = user.headlines ? { picks: [] } : user.sentences
      ? { facts: user.question.includes("unicorns") ? [fact("Unicorns", 7, "Unicorns kill 7 people a year")]
          : [fact("Mosquitoes", 760000, "Mosquitoes kill 760,000 people every year"), fact("Snakes", 100000, "Snakes kill 100,000 people a year"), fact("Dogs", 59000, "Dogs kill 59 000 people a year"), fact("Humans", 61651610, "World 61,651,610 deaths")] }
      : user.question && !user.facts
      ? { possible: true, measure: "people killed per year", items: [{ name: "Mosquitoes" }, { name: "Humans", search: "homicides per year" }], searches: ["deadliest animals"] }
      : user.question
      ? user.title ? { passed: true, reasons: "Checked." }
        : { figurable: true, chart: "auto", title: "Mosquitoes kill the most people", summary: "Estimates collected by Our World in Data.", x_title: "Animal", y_title: "Deaths per year",
            rows: [{ x: "Mosquitoes", y: 760000 }, { x: "Snakes", y: 100000 }, { x: "Dogs", y: 59000 }], facts: [1, 2, 3] }
      : user.feedback
      ? /impossible/.test(user.feedback) ? { figurable: false, reason: "The source does not say." }
        : { figurable: true, chart: "bar", topic: "Economy", title: `Fixed: ${user.story.title}`, summary: "Rewritten after the moderator's feedback.",
            x_title: "Year", y_title: "Amount", rows: /wrong/.test(user.feedback) ? [{ x: "2021", y: 12345 }, { x: "2022", y: 1 }] : user.story.rows }
      : user.article
      ? { figurable: true, chart: "line", title: `Figure: ${user.article.split(" ").slice(0, 2).join(" ")} by year`, summary: "The value changed in each year reported.",
          x_title: "Year", y_title: "Amount", rows: [...user.article.matchAll(/(\d+) in (\d{4})/g)].map((m) => ({ x: m[2], y: Number(m[1]) + (user.article.includes("INVENTED") ? 990 : 0) })) }
      : { passed: !user.source_text.includes("DOUBT"), reasons: "Checked." };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: "```json\n" + JSON.stringify(answer) + "\n```" } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }));
  });
  await new Promise((r) => ai.listen(0, "127.0.0.1", r));
});
after(async () => { ai.close(); await be.close(); });

test("without an AI model, only official statistics are submitted, and all wait for a moderator", async () => {
  const [headlines, stories] = await runWorker();
  assert.equal(headlines.new, 5);
  assert.equal(stories.submitted, 2);
  assert.equal((await be.db.query("select count(distinct topic)::int n from stories")).rows[0].n, 2, "two different sections");
  assert.deepEqual((await be.db.query("select distinct status, checked_by from stories")).rows, [{ status: "pending_review", checked_by: "official-data" }]);
  assert.match(stories.news, /skipped/);
});

test("with a model: news is submitted with its check result, invented numbers are dropped, repeats are skipped", async () => {
  const env = { AI_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_MODEL: "open-model", AI_API_KEY: "k" };
  const [headlines, stories] = await runWorker(env);
  assert.equal(headlines.new, 0);
  // 2 further official stories plus two articles, one of which failed its check
  assert.deepEqual([stories.submitted, stories.analyzed], [4, 2], "articles from last week are not read again");
  const { rows: checks } = await be.db.query("select passed, count(*)::int n from verifications where verifier = 'open-model' group by 1 order by 1");
  assert.deepEqual(checks, [{ passed: false, n: 1 }, { passed: true, n: 1 }]);
  assert.equal(stories.errors.filter((e) => /Numbers not in the article/.test(e)).length, 1);
  assert.deepEqual(asked[0], { model: "open-model", auth: "Bearer k" });
  const { rows } = await be.db.query("select count(*)::int n from ai_usage");
  assert.equal(rows[0].n, asked.length);
});

test("the AI fixes what moderators send back, and hands back what it can't", async () => {
  const env = { AI_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_MODEL: "open-model" };
  const { rows } = await be.db.query("select id, title from stories order by id limit 3");
  const mod = "00000000-0000-0000-0000-0000000000aa";
  await be.db.query(`insert into auth.users (id, email) values ('${mod}', 'mod@test.invalid')`);
  await be.db.query(`update profiles set role = 'moderator' where id = '${mod}'`);
  const review = (id, feedback) => asUser(be.db, { role: "authenticated", sub: mod }, (tx) => tx.query("select review_story($1, 'changes', $2)", [id, feedback]));
  await review(rows[0].id, "Use a bar figure instead.");
  await review(rows[1].id, "This is impossible to fix.");
  await review(rows[2].id, "The amounts are wrong.");

  const [, , off] = await runWorker();
  assert.equal(off, null, "without a model they keep waiting");
  const [, , first] = await runWorker(env);
  assert.deepEqual([first.resubmitted, first.handed_back], [1, 1]);
  const state = async (i) => (await be.db.query("select status, revision, title, checked_by, ai_error from stories where id = $1", [rows[i].id])).rows[0];
  assert.deepEqual(await state(0), { status: "pending_review", revision: 2, title: `Fixed: ${rows[0].title}`, checked_by: "ai", ai_error: null });
  assert.equal((await be.db.query("select kind from figures where story_id = $1", [rows[0].id])).rows[0].kind, "comparison");
  const back = await state(1);
  assert.deepEqual([back.status, back.revision, back.ai_error], ["pending_review", 1, "The source does not say."]);

  assert.equal((await state(2)).status, "changes_requested", "invented numbers are refused, then tried again");
  await runWorker(env);
  const [, , third] = await runWorker(env);
  assert.equal(third.handed_back, 1);
  assert.match((await state(2)).ai_error, /Numbers not in the article: \[12345/);
});

test("waits when the AI host says to slow down, and stops when the day's limit is gone", async () => {
  await be.db.query("delete from stories where title like 'Figure:%'");
  const env = { AI_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_MODEL: "open-model" };
  slowDown = ["1"];
  const [, stories] = await runWorker(env);
  assert.equal(slowDown.length, 0);
  assert.equal(stories.analyzed, 2, "no article is lost");
  await be.db.query("delete from stories where title like 'Figure:%'");
  slowDown = ["3600"];
  const [, tired] = await runWorker(env);
  assert.deepEqual([tired.analyzed, tired.errors.filter((e) => /limit is used up/.test(e)).length], [0, 1]);
});

test("a creative prompt becomes a story with proven sources, and an unanswerable one fails with a reason", async () => {
  const env = { AI_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_MODEL: "open-model" };
  const add = (prompt, day) => be.db.query("insert into creative_prompts (prompt, run_on) values ($1, current_date + $2::int)", [prompt, day]);
  await add("Which animals kill the most people?", 0);
  await add("A question for next week, please", 7);
  const creative = async (extra) => (await runWorker({ ...env, ...extra })).at(-1);

  const done = await creative({ AI_SEARCH_MODEL: "search-model" });
  assert.deepEqual([done.prompt, done.sources, searches], ["done", 3, ["search-model"]], "one good page answers it; only the item it lacks is searched for");
  const { rows: [s] } = await be.db.query("select s.*, f.data, v.passed from stories s join figures f on f.story_id = s.id join verifications v on v.story_id = s.id where s.id = $1", [done.story]);
  assert.deepEqual([s.status, s.topic, s.prompt, s.passed, s.data.length], ["pending_review", "Creative", "Which animals kill the most people?", true, 3]);
  assert.ok(!/61,?651,?610/.test(s.source_excerpt), "a number whose sentence isn't on the page is dropped");
  assert.equal(await creative({ AI_SEARCH_MODEL: "search-model" }), null, "next week's prompt waits");

  await add("How many people do unicorns kill?", 0);
  const failed = await creative({ AI_SEARCH_MODEL: "search-model" });
  assert.equal(failed.prompt, "waiting");
  assert.ok(searches.length > 1, "the web is searched when free pages have nothing");
  assert.match(failed.errors[0], /Only 0 numbers could be confirmed/);
  assert.equal(await creative({ AI_SEARCH_MODEL: "search-model" }), null, "tries again tomorrow, not now");
});

test("the monthly token limit stops AI calls", async () => {
  const before = asked.length;
  const [, stories] = await runWorker({ AI_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_MODEL: "m", AI_MONTHLY_TOKEN_LIMIT: "10" });
  assert.equal(asked.length, before);
  assert.ok(stories.errors.some((e) => /token limit/.test(e)));
});
