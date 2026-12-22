// Runs the Python worker against the real schema with a stand-in AI host and fixed news.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startBackend } from "./server.mjs";

const workerDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../worker");
let be, ai, asked = [];

const DRIVER = `
import json
from piebook import feeds, worldbank, pipeline
from piebook.ai import Ai
from piebook.db import Db
def item(n, title, text):
    return {"outlet": "BBC News", "url": f"https://www.bbc.com/news/{n}", "title": title, "published_at": "2026-12-20T00:00:00Z", "text": text}
feeds.fetch_feeds = lambda limit=15: ([
    item("good", "Exports climb again", "Exports were 40 in 2021 and 52 in 2022 and 61 in 2023."),
    item("doubt", "Rice harvest shrinks sharply", "Harvest DOUBT was 9 in 2021 and 7 in 2022 and 3 in 2023."),
    item("invented", "Tourism numbers in Peru", "Tourism INVENTED was 9 in 2021 and 7 in 2022 and 3 in 2023."),
    item("plain", "A quiet day in town", "Nothing to count here."),
], [])
feeds.fetch_guardian = lambda hours=66: []
worldbank.fetch_story = lambda code: worldbank.make_story(code, [(str(2005 + i), 15 + 3 * i) for i in range(15)])
db = Db()
print(json.dumps([pipeline.run_headlines(db), pipeline.run_stories(db, Ai(db))]))
`;

const runWorker = (env = {}) => new Promise((resolve, reject) => {
  const p = spawn("python", ["-c", DRIVER], { cwd: workerDir, env: { ...process.env, PYTHONIOENCODING: "utf-8",
    SUPABASE_URL: be.url, SUPABASE_SERVICE_ROLE_KEY: be.serviceKey, AI_BASE_URL: "", AI_MODEL: "", ...env } });
  let out = "", err = "";
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
  p.on("exit", (c) => (c ? reject(new Error(err)) : resolve(JSON.parse(out))));
});

before(async () => {
  be = await startBackend();
  ai = createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const { messages, model } = JSON.parse(body), user = JSON.parse(messages[1].content);
    asked.push({ model, auth: req.headers.authorization });
    const answer = user.article
      ? { figurable: true, chart: "line", title: `Figure: ${user.article.split(" ").slice(0, 2).join(" ")} by year`, summary: "The value changed in each year reported.",
          x_title: "Year", y_title: "Amount", rows: [...user.article.matchAll(/(\d+) in (\d{4})/g)].map((m) => ({ x: m[2], y: user.article.includes("INVENTED") ? 999 : Number(m[1]) })) }
      : { passed: !user.source_text.includes("DOUBT"), reasons: "Checked." };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: "```json\n" + JSON.stringify(answer) + "\n```" } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }));
  });
  await new Promise((r) => ai.listen(0, "127.0.0.1", r));
});
after(async () => { ai.close(); await be.close(); });

test("without an AI model, only official statistics are published", async () => {
  const [headlines, stories] = await runWorker();
  assert.equal(headlines.new, 4);
  assert.deepEqual([stories.published, stories.review], [3, 0]);
  assert.match(stories.news, /skipped/);
});

test("with a model: verified news publishes, doubtful waits, invented numbers are dropped, repeats are skipped", async () => {
  const env = { AI_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_MODEL: "open-model", AI_API_KEY: "k" };
  const [headlines, stories] = await runWorker(env);
  assert.equal(headlines.new, 0);
  // 3 further World Bank stories plus one verified article
  assert.deepEqual([stories.published, stories.review, stories.analyzed], [4, 1, 2]);
  assert.equal(stories.errors.filter((e) => /Numbers not in the article/.test(e)).length, 1);
  assert.deepEqual(asked[0], { model: "open-model", auth: "Bearer k" });
  const { rows } = await be.db.query("select count(*)::int n from ai_usage");
  assert.equal(rows[0].n, asked.length);
});

test("the monthly token limit stops AI calls", async () => {
  const before = asked.length;
  const [, stories] = await runWorker({ AI_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_MODEL: "m", AI_MONTHLY_TOKEN_LIMIT: "10" });
  assert.equal(asked.length, before);
  assert.ok(stories.errors.some((e) => /token limit/.test(e)));
});
