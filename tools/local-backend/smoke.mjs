// Builds the website for production, serves it against sample data and checks every public page.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startBackend } from "./server.mjs";

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../web");
const next = path.join(web, "node_modules/next/dist/bin/next");
const PORT = 3111, SITE = `http://localhost:${PORT}`;
const be = await startBackend({ seed: true });
// A stand-in for MET Norway, so tests never ask the real one. Two of twenty cities fail (one of the 6th to 10th, one of the last five), and the page should not mind.
let asked = 0, agent = "";
const weather = createServer((req, res) => {
  agent = req.headers["user-agent"];
  if (asked++ % 10 === 9) { res.writeHead(500); return res.end(); }
  const start = Math.floor(Date.now() / 3600_000) * 3600_000;
  const block = { summary: { symbol_code: "rain" }, details: { precipitation_amount: 1 } };
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ properties: { timeseries: Array.from({ length: 200 }, (_, i) => ({ time: new Date(start + i * 3600_000).toISOString(),
    data: { instant: { details: { air_temperature: 20 + (i % 24) / 4 } }, next_1_hours: block, next_6_hours: block, next_12_hours: block } })) } }));
});
await new Promise((r) => weather.listen(0, "127.0.0.1", r));
const env = { ...process.env, WEATHER_BASE_URL: `http://127.0.0.1:${weather.address().port}`, NEXT_PUBLIC_SUPABASE_URL: be.url, NEXT_PUBLIC_SUPABASE_ANON_KEY: be.anonKey, SUPABASE_SERVICE_ROLE_KEY: be.serviceKey, NEXT_PUBLIC_SITE_URL: SITE };

// A story that has ended, and a column.
const { rows: [{ id: ended }] } = await be.db.query(`insert into stories (author_id, source_url, title, summary, status, content_hash, published_at)
  select author_id, 'https://example.com/ended', 'Ended story about lighthouses', summary, 'published', 'ended', now() - interval '40 days' from stories where id = 1 returning id`);
await be.db.query("insert into figures (story_id, kind, chart_spec, data) select $1, kind, chart_spec, data from figures where story_id = 1", [ended]);
await be.db.query("insert into columnists (user_id) select author_id from stories where id = 1");
await be.db.query(`insert into columns (author_id, title, body, source_url, kind, chart_spec, data, status, published_at)
  select s.author_id, 'A column about umbrellas', repeat('Umbrellas say a lot about a city. ', 12) || E'\n\n## Why it matters\n\n<script>alert(1)</script>', 'https://example.com/umbrellas', f.kind, f.chart_spec, f.data, 'published', now()
    from stories s join figures f on f.story_id = s.id where s.id = 1`);
// And one in plain text, without a source.
await be.db.query("insert into columns (author_id, title, body, status, published_at) select author_id, 'A walk without a map', repeat('Getting lost is a way to see. ', 14), 'published', now() - interval '1 hour' from stories where id = 1");
// A question about the commute story, which must then stay off the front page.
await be.db.query("insert into guesses (story_id, question, answer, low, high, step, unit, day) values (2, 'How long is the way to work, in minutes?', 40, 0, 100, 1, 'minutes', current_date)");

let failed = false, server;
const check = (ok, what) => { console.log(ok ? "ok  " : "FAIL", what); failed ||= !ok; };

try {
  const build = await new Promise((resolve) => {
    let out = "";
    const p = spawn(process.execPath, [next, "build"], { cwd: web, env });
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
    p.on("exit", (code) => resolve({ code, out }));
  });
  check(build.code === 0, "production build");
  if (build.code) throw new Error(build.out.slice(-3000));

  let log = "";
  server = spawn(process.execPath, [next, "start", "-p", String(PORT)], { cwd: web, env });
  server.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 60; i++) {
    try { await fetch(`${SITE}/about`); break; } catch { await new Promise((r) => setTimeout(r, 300)); }
  }

  const pages = {
    "/": "City rainfall", "/latest": "City rainfall", "/latest?page=9": "no more stories", "/topic/world": "City rainfall",
    "/topic/sport": "No Sport stories right now", "/topic/nope": "find that page", "/forecasts": "No forecasts", "/search?q=commute": "commute time",
    "/search?q=zzz": "Nothing found", "/story/1": "How this was checked", "/story/999": "find that page", "/about": "What a forecast means",
    "/embed/1": "Figure: PieBook", "/feed.xml": "<rss", "/sitemap.xml": "/by/piebook-ai", "/robots.txt": "Disallow: /admin",
    "/weather": "MET Norway", "/weather?city=moscow": ">Moscow</h2>", "/weather?city=nowhere": "Around the world", "/api/feed": "City rainfall", "/api/feed?topic=sport": "[]", "/api/feed?topic=nope": "Unknown topic", "/api/headlines": "null",
    "/archive": "lighthouses", "/archive?topic=sport": "Nothing here yet", [`/story/${ended}`]: "From the archive", "/search?q=lighthouse": "lighthouses", [`/api/stories/${ended}`]: "lighthouses",
    "/columns": "umbrellas", "/columns/1": "Why it matters", "/columns/2": "About this column", "/login?new=1": "Create your account", "/columns/999": "find that page", "/by/piebook-ai": "This is software, not a person", "/by/piebook-ai?show=columns": "umbrellas", "/columns/by/piebook-ai": "This is software", "/by/nobody": "find that page", "/following": "/login",
    "/write": "/login", "/write/1": "/login", "/moderate/columns": "/login", "/admin/readers": "/login", "/manifest.webmanifest": "PieBook",
    "/api/stories/2": "commute", "/api/stories/999": "not found", "/submit": "/login", "/admin": "/login", "/admin/people": "/login", "/admin/people/1": "/login", "/admin/applications": "/login", "/admin/ai": "/login", "/admin/log": "/login", "/moderate/history": "/login", "/moderate": "/login", "/moderate/prompts": "/login", "/topic/creative": "No Creative stories right now", "/topic/digs": "dug up from open data", "/submit/1": "/login", "/account": "/login", "/account/work": "/login", "/account/public": "/login", "/account/settings": "/login",
    "/guess": "How long is the way to work", "/guess/1": "How long is the way to work", "/guess/99": "find that page", "/guess/x": "find that page", "/bangladesh": "No stories about Bangladesh yet", "/write-for-us": "Apply to write",
    "/moderate/guess": "/login", "/moderate/post": "/login",
    "/account/password": "/login", "/auth/callback": "Sign in",
  };
  for (const [page, want] of Object.entries(pages)) {
    const text = await (await fetch(SITE + page)).text();
    check(text.includes(want), page);
  }
  for (const [file, width, height] of [["wide.png", 1200, 630], ["post.png", 1080, 1350]]) {
    const png = Buffer.from(await (await fetch(`${SITE}/card/1/${file}`)).arrayBuffer());
    check(png.toString("latin1", 1, 4) === "PNG" && png.readUInt32BE(16) === width && png.readUInt32BE(20) === height, `share card ${file}`);
  }
  check((await (await fetch(`${SITE}/story/1`, { headers: { "user-agent": "facebookexternalhit/1.1" } })).text()).includes(`property="og:image" content="${SITE}/card/1/wide.png?v=`), "links show the card on social sites");
  for (const key of ["1", ended, "c1"]) {
    const r = await fetch(`${SITE}/figure/${key}/card-0.svg?v=1`), svg = await r.text();
    check(r.headers.get("content-type").startsWith("image/svg+xml") && svg.startsWith("<svg") && !svg.includes("<text") && svg.length < 150_000 && /s-maxage=86400/.test(r.headers.get("cache-control")), `drawn figure ${key} (${Math.round(svg.length / 1024)} KB)`);
  }
  check((await fetch(`${SITE}/figure/1/huge-0.svg`)).status === 404 && (await fetch(`${SITE}/figure/999/card-0.svg`)).status === 404, "unknown figures are refused");
  const front = await (await fetch(SITE)).text();
  for (const [page, text] of [["/", front], ["/guess", await (await fetch(`${SITE}/guess`)).text()], ["/guess/1", await (await fetch(`${SITE}/guess/1`)).text()]]) {
    check(text.includes("How long is the way to work") && !/commute/i.test(text) && !text.includes("story_id"), `${page} asks the question and never gives the answer away`);
  }
  const preview = await (await fetch(`${SITE}/guess/1`, { headers: { "user-agent": "facebookexternalhit/1.1" } })).text();
  check(preview.includes(`property="og:image" content="${SITE}/card/g1/wide.png"`) && !/commute/i.test(preview), "a shared question shows its own card");
  check((await fetch(`${SITE}/card/g1/post.png`)).ok && (await fetch(`${SITE}/card/g99/wide.png`)).status === 404, "questions have share cards");
  const reading = await (await fetch(`${SITE}/story/1`)).text();
  check([front, reading].every((t) => t.includes('aria-label="PieBook on Instagram"') && t.includes("Follow on Instagram")), "every page leads to Instagram");
  check(front.includes('name="google-site-verification"'), "Google can verify the site");
  check(front.includes("Weather today") && front.includes("World weather, next 24 hours:") && !front.includes("In Dhaka") && front.includes("in the next 24 hours"), "the front page has the weather");
  check(asked <= 40 && /^PieBook\/1\.0 https:\/\//.test(agent), `the forecast is kept, not asked for on every visit (${asked} requests)`);
  check(!front.includes("lighthouses") && front.includes("umbrellas"), "the front page has the column but not the ended story");
  check(!(await (await fetch(`${SITE}/columns/1`)).text()).includes("<script>alert(1)"), "a column can't run code");
  check((await fetch(`${SITE}/card/c1/wide.png`)).ok, "columns have share cards");
  check((await fetch(`${SITE}/card/c2/wide.png`)).ok && (await fetch(`${SITE}/card/c2/post.png`)).ok && (await fetch(`${SITE}/figure/c2/card-0.svg`)).status === 404, "a column in plain text has a card and no figure");
  check(front.includes("A walk without a map") && front.includes("Create a free account.") && front.includes("/login?new=1"), "the front page invites people to write");
  check((await fetch(`${SITE}/card/999/wide.png`)).status === 404 && (await fetch(`${SITE}/card/1/huge.png`)).status === 404, "unknown cards are refused");
  await be.db.query("update stories set title = 'Changed after the build' where id = 1");
  check((await (await fetch(SITE)).text()).includes("Changed after the build"), "new content appears without a rebuild");
  await be.db.query("update stories set status = 'rejected' where id = 1");
  check(!(await (await fetch(SITE)).text()).includes("Changed after the build"), "removed content disappears");
  check(!log.trim(), `no server errors ${log.slice(0, 1500)}`);
} catch (e) {
  check(false, e.message);
} finally {
  server?.kill();
  weather.close();
  await be.close();
}
process.exit(failed ? 1 : 0);
