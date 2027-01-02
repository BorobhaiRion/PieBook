// Exercises the real migrations and row-level security through HTTP.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startBackend } from "./server.mjs";

let be;
const users = {};
const SPEC = { mark: "bar", encoding: { x: { field: "a", type: "nominal" }, y: { field: "b", type: "quantitative" } } };
const story = (o = {}) => ({
  p_url: "https://www.bbc.com/news/one", p_title: "Exports rise in three regions", p_summary: "A summary written in our own words.",
  p_excerpt: "Exports rose to 5.", p_kind: "comparison", p_spec: SPEC, p_data: [{ a: "x", b: 5 }], ...o,
});

async function call(method, path, body, token = be.anonKey, headers = {}) {
  const res = await fetch(be.url + path, {
    method, headers: { apikey: be.anonKey, authorization: `Bearer ${token}`, "content-type": "application/json", ...headers },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const rpc = (fn, body, token) => call("POST", `/rest/v1/rpc/${fn}`, body, token);

before(async () => {
  be = await startBackend();
  for (const name of ["admin", "rep", "reader", "mod"]) {
    const r = await call("POST", "/auth/v1/signup", { email: `${name}@test.invalid`, password: "test-password", data: { display_name: name } });
    users[name] = { id: r.body.user.id, token: r.body.access_token };
  }
  await be.db.query("update profiles set role = 'admin', reporter_verified = true where id = $1", [users.admin.id]);
  assert.equal((await rpc("set_user_role", { target: users.mod.id, new_role: "moderator" }, users.admin.token)).status, 204);
});
after(() => be.close());

test("signup creates a reader who cannot promote themselves", async () => {
  const { body } = await call("GET", `/rest/v1/profiles?select=display_name,role&id=eq.${users.reader.id}`, undefined, users.reader.token);
  assert.deepEqual(body, [{ display_name: "reader", role: "reader" }]);
  const up = await call("PATCH", `/rest/v1/profiles?id=eq.${users.reader.id}`, { role: "admin" }, users.reader.token);
  assert.equal(up.status, 403);
  assert.notEqual((await rpc("set_user_role", { target: users.reader.id, new_role: "admin" }, users.reader.token)).status, 204);
  assert.equal((await call("PATCH", `/rest/v1/profiles?id=eq.${users.reader.id}`, { display_name: "New" }, users.reader.token)).status, 204);
});

test("only people who publish can be looked up", async () => {
  const list = async (token, select = "id,role") => (await call("GET", `/rest/v1/profiles?select=${select}`, undefined, token)).body;
  assert.deepEqual((await list()).map((p) => p.role), ["ai_reporter"], "guests see no readers, moderators or admins");
  assert.deepEqual((await list(users.reader.token)).map((p) => p.role).sort(), ["ai_reporter", "reader"], "and yourself");
  assert.equal((await list(users.admin.token)).length, 5, "admins see everyone");
  assert.equal((await call("GET", "/rest/v1/profiles?select=created_at")).status, 403, "join dates are not for guests");
});

test("names are checked at sign-up too", async () => {
  for (const [email, name, want] of [["fake@test.invalid", "PieBook AI", "Reader"], ["long@test.invalid", "x".repeat(5000), "Reader"], ["ok@test.invalid", "Ana Lima", "Ana Lima"]]) {
    const { body } = await call("POST", "/auth/v1/signup", { email, password: "test-password", data: { display_name: name } });
    assert.equal((await be.db.query("select display_name from profiles where id = $1", [body.user.id])).rows[0].display_name, want);
    await be.db.query("delete from auth.users where id = $1", [body.user.id]);
  }
});

test("reporter application is approved by an admin only", async () => {
  const app = { user_id: users.rep.id, full_name: "Rep Orter", statement: "I would like to report on trade figures." };
  assert.equal((await call("POST", "/rest/v1/reporter_applications", { ...app, status: "approved" }, users.rep.token)).status, 403);
  assert.equal((await call("POST", "/rest/v1/reporter_applications", { ...app, portfolio_url: "javascript:alert(1)" }, users.rep.token)).status, 400);
  assert.equal((await call("POST", "/rest/v1/reporter_applications", app, users.rep.token)).status, 201);
  assert.equal((await call("POST", "/rest/v1/reporter_applications", app, users.rep.token)).status, 409);
  assert.deepEqual((await call("GET", "/rest/v1/reporter_applications?select=id", null, users.reader.token)).body, []);
  const { body: [{ id }] } = await call("GET", "/rest/v1/reporter_applications?select=id&status=eq.pending", null, users.admin.token);
  assert.equal((await rpc("submit_story", story(), users.rep.token)).status, 403);
  assert.notEqual((await rpc("review_reporter_application", { application_id: id, approve: true }, users.rep.token)).status, 204);
  assert.equal((await rpc("review_reporter_application", { application_id: id, approve: true, note: null }, users.admin.token)).status, 204);
});

test("stories cannot bypass checks", async () => {
  const direct = { author_id: users.rep.id, source_url: "https://bbc.com/x", title: "Straight to publish", summary: "Skipping every check here.", status: "published", content_hash: "x" };
  assert.equal((await call("POST", "/rest/v1/stories", direct, users.rep.token)).status, 403);
  for (const fn of ["submit_ai_story", "create_story"]) {
    const args = fn === "create_story" ? { p_author: users.rep.id, ...story(), p_prediction: false } : story();
    assert.equal((await rpc(fn, fn === "create_story" ? { ...args, p_topic: "World" } : args, users.rep.token)).status, 403, fn);
  }
  assert.equal((await rpc("record_verification", { p_story: 1, p_verifier: "me", p_passed: true, p_reasons: "" }, users.rep.token)).status, 403);
  assert.equal((await rpc("submit_story", story({ p_url: "javascript:alert(1)" }), users.rep.token)).status, 400);
  for (const p_url of ["https://evil.example\\@un.org/a", "https://un.org@evil.example/a", "https://un.org /a"]) {
    assert.equal((await rpc("submit_story", story({ p_url }), users.rep.token)).status, 400, p_url);
  }
  assert.equal((await rpc("submit_story", story({ p_topic: "Gossip" }), users.rep.token)).status, 400);
  const evil = { ...SPEC, data: { url: "https://evil.example/x.json" } };
  assert.equal((await rpc("submit_story", story({ p_spec: evil }), users.rep.token)).status, 400);
});

const publicStory = async (id) => {
  const { status, body } = await call("GET", `/rest/v1/stories?select=status,checked_by,title&id=eq.${id}`);
  assert.equal(status, 200);
  return body[0];
};
const check = (id, passed = true, verifier = "ai") => rpc("record_verification", { p_story: id, p_verifier: verifier, p_passed: passed, p_reasons: "Note." }, be.serviceKey);
const review = (id, decision, feedback, who = "mod", revision) =>
  rpc("review_story", { p_story: id, p_decision: decision, p_feedback: feedback ?? null, ...(revision && { p_revision: revision }) }, users[who].token);
const queue = async (status = "pending_review", who = "mod") => (await rpc("review_queue", { p_status: status }, users[who].token)).body;

let published;
test("nothing is published without a moderator, even when every check passes", async () => {
  const { body: id } = await rpc("submit_story", story(), users.rep.token);
  published = id;
  assert.equal((await check(id)).body, "pending_review");
  assert.equal((await check(id, true, "official-data")).body, "pending_review");
  assert.equal(await publicStory(id), undefined, "hidden from the public");
  for (const who of ["rep", "reader"]) {
    assert.equal((await rpc("review_queue", {}, users[who].token)).status, 403);
    assert.equal((await review(id, "publish", null, who)).status, 403);
  }
  const [item] = await queue();
  assert.deepEqual([item.id, item.by_ai, item.check_passed, item.source_trusted, item.revision], [id, false, true, true, 1]);
  assert.equal((await review(id, "publish")).status, 204);
  const { body } = await call("GET", `/rest/v1/stories?select=id,score,checked_by,sources(name),profiles!stories_author_id_fkey(display_name),figures(kind,data)&id=eq.${id}`);
  assert.deepEqual(body, [{ id, score: 0, checked_by: "official-data", sources: { name: "BBC News" }, profiles: { display_name: "rep" }, figures: [{ kind: "comparison", data: [{ a: "x", b: 5 }] }] }]);
  for (const col of ["source_excerpt", "review_note"]) assert.equal((await call("GET", `/rest/v1/stories?select=${col}`)).status, 403, col);
  assert.equal((await review(id, "publish")).status, 400, "already decided");
});

test("moderators cannot manage people or write stories", async () => {
  const t = users.mod.token;
  assert.notEqual((await rpc("set_user_role", { target: users.mod.id, new_role: "admin" }, t)).status, 204);
  assert.deepEqual((await call("GET", "/rest/v1/reporter_applications?select=id", null, t)).body, []);
  assert.equal((await rpc("submit_story", story({ p_url: "https://bbc.com/mod" }), t)).status, 403);
  await call("PATCH", `/rest/v1/stories?id=eq.${published}`, { title: "Changed by hand" }, t);
  assert.equal((await publicStory(published)).title, story().p_title, "no editing behind the writer's back");
});

test("feedback goes to the writer, who fixes and resubmits", async () => {
  const p_url = "https://unknown.example/a", p_title = "Completely unrelated fishing numbers";
  const { body: id } = await rpc("submit_story", story({ p_url, p_title }), users.rep.token);
  await check(id, false);
  assert.equal((await review(id, "changes", "short")).status, 400, "feedback is required");
  assert.equal((await rpc("resubmit_story", { p_story: id, ...story({ p_url, p_title }) }, users.rep.token)).status, 403, "not sent back yet");
  assert.equal((await review(id, "changes", "Please use the official source.")).status, 204);

  const { body: [mine] } = await rpc("my_submissions", {}, users.rep.token);
  assert.deepEqual([mine.id, mine.status, mine.feedback], [id, "changes_requested", "Please use the official source."]);
  assert.equal((await rpc("my_submission", { p_story: id }, users.rep.token)).body.excerpt, "Exports rose to 5.");
  assert.equal((await rpc("my_submission", { p_story: id }, users.reader.token)).body, null, "private to its writer");
  assert.deepEqual((await queue("changes_requested")).map((q) => q.id), [id]);

  const fixed = { p_story: id, ...story({ p_url: "https://www.who.int/fish", p_title: "Fishing numbers from the official source", p_topic: "Economy", p_data: [{ a: "x", b: 7 }] }) };
  assert.equal((await rpc("resubmit_story", fixed, users.admin.token)).status, 403, "only its writer");
  assert.equal((await rpc("resubmit_story", { ...fixed, p_url: "https://www.bbc.com/news/one" }, users.rep.token)).status, 409, "link used by another story");
  assert.equal((await rpc("resubmit_story", fixed, users.rep.token)).body, 2);

  const item = (await queue()).find((q) => q.id === id);
  assert.deepEqual([item.revision, item.source_trusted, item.data[0].b, item.previous.data[0].b, item.previous.title], [2, true, 7, 5, p_title]);
  assert.equal((await review(id, "publish", null, "mod", 1)).status, 400, "decided on an old version");
  assert.equal((await review(id, "publish", null, "mod", 2)).status, 204);
  assert.deepEqual(await publicStory(id), { status: "published", checked_by: "editor", title: "Fishing numbers from the official source" });

  assert.equal((await review(id, "reject", "The source withdrew these numbers.")).status, 204, "a live story can be taken down");
  assert.equal(await publicStory(id), undefined);
});

test("the same link is refused; a similar title is pointed out", async () => {
  const same = await rpc("submit_story", story({ p_url: "http://bbc.com/news/one/?utm_source=x", p_title: "Something else entirely" }), users.rep.token);
  assert.equal(same.status, 409);
  const { body: id } = await rpc("submit_story", story({ p_url: "https://apnews.com/two", p_title: "Exports rise in three regions again" }), users.rep.token);
  await check(id);
  assert.match((await queue()).find((q) => q.id === id).check_reasons, /^Note\. Similar to story #\d+: Exports rise/);
  assert.equal((await review(id, "reject", "We already have this one.")).status, 204);
  assert.equal((await rpc("submit_story", story({ p_url: "https://apnews.com/two", p_title: "Exports rise, corrected" }), users.rep.token)).status, 200, "a person may try again");
});

test("nobody but the worker can ask about unpublished stories", async () => {
  for (const token of [undefined, users.reader.token, users.rep.token]) assert.equal((await rpc("find_duplicates", { p_url: "https://www.bbc.com/news/one", p_title: "x" }, token)).status, 403);
  assert.equal((await rpc("find_duplicates", { p_url: "https://www.bbc.com/news/one", p_title: "x" }, be.serviceKey)).status, 200);
});

test("a reporter promoted to moderator cannot approve their own story", async () => {
  const { body: id } = await rpc("submit_story", story({ p_url: "https://npr.org/own", p_title: "A story by a future moderator" }), users.rep.token);
  await rpc("set_user_role", { target: users.rep.id, new_role: "moderator" }, users.admin.token);
  assert.equal((await review(id, "publish", null, "rep")).status, 403);
  await rpc("set_user_role", { target: users.rep.id, new_role: "reporter" }, users.admin.token);
  assert.equal((await review(id, "publish", null, "admin")).status, 204);
});

test("AI revisions are server-only and give up after three tries", async () => {
  const { body: id } = await rpc("submit_ai_story", story({ p_url: "https://dw.com/ai", p_title: "Automated story about rice" }), be.serviceKey);
  await review(id, "changes", "Name the country in the title.");
  for (const [fn, args] of [["ai_revision_queue", {}], ["ai_revision_failed", { p_story: id, p_reason: "x" }], ["resubmit_ai_story", { p_story: id, ...story() }]]) {
    assert.equal((await rpc(fn, args, users.admin.token)).status, 403, fn);
  }
  const fail = async () => (await rpc("ai_revision_failed", { p_story: id, p_reason: "No country in the source" }, be.serviceKey)).body;
  assert.deepEqual([await fail(), await fail(), await fail()], ["changes_requested", "changes_requested", "pending_review"]);
  assert.equal((await queue()).find((q) => q.id === id).ai_error, "No country in the source");
  await review(id, "reject", "Not possible to fix.");
  assert.equal((await rpc("submit_ai_story", story({ p_url: "https://dw.com/ai", p_title: "Automated story about rice" }), be.serviceKey)).status, 409, "rejected AI stories stay away");
});

test("search finds published stories only", async () => {
  const ids = async (q) => (await rpc("search_stories", { p_query: q })).body.map((r) => r.id);
  assert.ok((await ids("export region")).includes(published));
  assert.deepEqual(await ids("fishing"), [], "taken down");
  assert.deepEqual(await ids("'; drop table stories --"), []);
});

test("votes are private, one per story, and keep the score right", async () => {
  const vote = (value, who) => call("POST", "/rest/v1/votes", { user_id: users[who].id, story_id: published, value }, users[who].token, { prefer: "resolution=merge-duplicates" });
  const score = async () => (await call("GET", `/rest/v1/stories?select=score&id=eq.${published}`)).body[0].score;
  assert.equal((await vote(1, "reader")).status, 201);
  assert.equal((await vote(1, "rep")).status, 201);
  assert.equal(await score(), 2);
  assert.equal((await vote(-1, "reader")).status, 201);
  assert.equal(await score(), 0);
  assert.equal((await call("GET", "/rest/v1/votes?select=value", null, users.reader.token)).body.length, 1);
  assert.equal((await call("GET", "/rest/v1/votes?select=value")).status, 403);
  assert.equal((await call("POST", "/rest/v1/votes", { user_id: users.rep.id, story_id: published, value: 1 }, users.reader.token)).status, 403);
  await call("DELETE", `/rest/v1/votes?user_id=eq.${users.reader.id}&story_id=eq.${published}`, null, users.reader.token);
  assert.equal(await score(), 1);
});

test("stories last a week; the three most upvoted stay two days longer", async () => {
  await be.db.query("update stories set published_at = now() - interval '30 days' where status = 'published'");
  const ids = {};
  for (const [name, hours, score] of [["fresh", 167, 0], ["old", 169, 0], ["first", 190, 9], ["second", 190, 8], ["third", 215, 7], ["fourth", 170, 6], ["ancient", 217, 50], ["disliked", 170, -2]]) {
    const { rows: [{ id }] } = await be.db.query(
      `insert into stories (author_id, source_url, title, summary, status, content_hash, published_at, score)
       values ($1, 'https://who.int/' || $2::text, 'Lifetime story ' || $2::text, 'A summary that is long enough.', 'published', md5(normalize_url('https://who.int/' || $2::text)), now() - $3 * interval '1 hour', $4) returning id`, [users.rep.id, name, hours, score]);
    await be.db.query("insert into figures (story_id, kind, chart_spec, data) values ($1, 'comparison', $2, $3)", [id, JSON.stringify(SPEC), JSON.stringify([{ a: "x", b: 5 }])]);
    ids[name] = id;
  }
  const seen = async (token) => (await call("GET", "/rest/v1/stories?select=title&order=id", null, token)).body.map((r) => r.title.split(" ").pop());
  const live = ["fresh", "first", "second", "third"];
  assert.deepEqual(await seen(), live);
  assert.deepEqual(await seen(users.reader.token), live, "signed-in readers see the same");
  assert.equal((await call("GET", "/rest/v1/figures?select=id")).body.length, 4, "figures end with their story");
  assert.equal((await rpc("search_stories", { p_query: "lifetime" })).body.length, 4, "search too");
  assert.equal((await rpc("my_submissions", {}, users.rep.token)).body.filter((x) => x.live).length, 4, "writers can tell");

  const archived = (await rpc("archived_stories", { p_limit: 50 })).body.map((s) => s.title.split(" ").pop());
  assert.ok(["old", "fourth", "ancient", "disliked"].every((n) => archived.includes(n)) && !live.some((n) => archived.includes(n)), "each story is in one place");
  const vote = (id) => call("POST", "/rest/v1/votes", { user_id: users.reader.id, story_id: id, value: 1 }, users.reader.token);
  assert.equal((await vote(ids.fourth)).status, 403, "an ended story can't be voted back");
  assert.equal((await vote(ids.fresh)).status, 201);
  assert.equal((await rpc("submit_story", story({ p_url: "https://who.int/old", p_title: "The same link once more" }), users.rep.token)).status, 409, "its link stays taken");

  await review(ids.old, "changes", "Please update the numbers.");
  await rpc("resubmit_story", { p_story: ids.old, ...story({ p_url: "https://who.int/old", p_title: "Lifetime story renewed" }) }, users.rep.token);
  await review(ids.old, "publish");
  assert.ok((await seen()).includes("renewed"), "approval starts a new week");
});

test("creative prompts: staff only, two in any five days, one a day", async () => {
  const day = async (n) => (await be.db.query("select (current_date + $1::int)::text d", [n])).rows[0].d;
  const ask = async (n, who = "mod", prompt = "Which animals kill the most people?") =>
    rpc("request_creative", { p_prompt: prompt, p_day: n === null ? null : await day(n) }, users[who].token);
  const list = async (who = "admin") => (await rpc("creative_prompt_list", {}, users[who].token)).body;
  for (const who of ["rep", "reader"]) {
    assert.equal((await ask(0, who)).status, 403, who);
    assert.equal((await rpc("creative_prompt_list", {}, users[who].token)).status, 403, who);
  }
  assert.equal((await rpc("creative_calendar", { p_days: 21 }, users.mod.token)).body.length, 21);
  assert.deepEqual((await rpc("creative_calendar", {}, users.reader.token)).body, []);
  assert.equal((await ask(-1)).status, 400, "not in the past");
  assert.equal((await ask(0, "mod", "too short")).status, 400);

  assert.equal((await ask(0)).body, await day(0));
  assert.match((await ask(0)).body.message, /That day is full\. The next free day is/);
  assert.equal((await ask(null, "admin", "How tall are the tallest buildings?")).body, await day(1), "next free day");
  for (const n of [2, 3, 4]) assert.equal((await ask(n)).status, 400, `day ${n} would make three in five`);
  assert.equal((await ask(7)).status, 200);
  assert.equal((await ask(null)).body, await day(5), "days 1, 5 and 7: never three in any five");
  assert.equal((await ask(6)).status, 400);

  // Changing days: moderators keep to free days, admins can swap.
  const [first, second] = (await list()).filter((c) => c.status === "waiting");
  assert.equal((await rpc("update_creative", { p_id: second.id, p_prompt: "Someone else's prompt, changed", p_day: second.run_on }, users.mod.token)).status, 403);
  assert.equal((await rpc("update_creative", { p_id: first.id, p_prompt: first.prompt, p_day: second.run_on }, users.mod.token)).status, 400, "taken");
  assert.equal((await rpc("update_creative", { p_id: second.id, p_prompt: second.prompt, p_day: first.run_on }, users.admin.token)).status, 204);
  assert.equal((await list())[0].id, second.id, "moved to the front");

  // The AI's side is closed to people, even admins.
  for (const fn of ["next_creative_prompt", "creative_failed", "submit_creative"]) assert.equal((await rpc(fn, fn === "next_creative_prompt" ? {} : fn === "creative_failed" ? { p_id: 1, p_reason: "x" } : { p_prompt: 1, p_title: "x", p_summary: "x", p_excerpt: "x", p_kind: "comparison", p_spec: {}, p_data: [], p_sources: [] }, users.admin.token)).status, 403, fn);

  // A failure waits a day, then gives up, and frees its day.
  const next = async () => (await rpc("next_creative_prompt", {}, be.serviceKey)).body;
  assert.equal((await next())[0].id, second.id);
  assert.equal((await rpc("creative_failed", { p_id: second.id, p_reason: "Only 2 numbers found" }, be.serviceKey)).body, "waiting");
  assert.deepEqual(await next(), [], "not twice on one day");
  assert.equal((await rpc("cancel_creative", { p_id: first.id }, users.rep.token)).status, 400);
  await be.db.query("update creative_prompts set last_attempt = now() - interval '1 day' where id = $1", [second.id]);
  assert.equal((await rpc("creative_failed", { p_id: second.id, p_reason: "Only 2 numbers found" }, be.serviceKey)).body, "failed");
  assert.equal((await list()).find((c) => c.id === second.id).error, "Only 2 numbers found");
  assert.equal((await ask(0)).status, 200, "a failed prompt doesn't use up the limit");
});

test("creative stories carry their prompt and sources, and nobody approves their own prompt", async () => {
  const [{ id, prompt }] = (await rpc("next_creative_prompt", {}, be.serviceKey)).body;
  const sources = [{ url: "https://ourworldindata.org/deadliest-animals", label: "Mosquitoes", quote: "760,000 people" }, { url: "https://www.bbc.com/news/one", label: "Snakes", quote: "100,000" }];
  const args = { p_prompt: id, p_title: "Mosquitoes kill the most people", p_summary: "A summary that is long enough here.", p_excerpt: "facts", p_kind: "comparison", p_spec: SPEC, p_data: [{ a: "x", b: 5 }], p_sources: sources };
  assert.notEqual((await rpc("submit_creative", { ...args, p_sources: [{ ...sources[0], url: "javascript:alert(1)" }] }, be.serviceKey)).status, 200);
  const { body: story_id } = await rpc("submit_creative", args, be.serviceKey);
  assert.notEqual((await rpc("submit_creative", args, be.serviceKey)).status, 200, "one story per prompt");
  await check(story_id);
  assert.deepEqual((await call("GET", "/rest/v1/story_sources?select=url")).body, [], "hidden until approved");

  const item = (await queue()).find((q) => q.id === story_id);
  assert.deepEqual([item.prompt, item.is_own, item.sources.map((x) => x.quote)], [prompt, true, ["760,000 people", "100,000"]]);
  assert.equal((await review(story_id, "publish")).status, 403, "the moderator asked for it");
  assert.equal((await review(story_id, "changes", "Say where the numbers are from.", "admin")).status, 204);
  assert.equal((await rpc("resubmit_ai_story", { p_story: story_id, ...story({ p_url: "https://www.bbc.com/news/one", p_title: "Mosquitoes are deadliest" }), p_topic: "Creative" }, be.serviceKey)).body, 2, "may share a page with another story");
  assert.equal((await review(story_id, "publish", null, "admin")).status, 204);

  const { body: [shown] } = await call("GET", `/rest/v1/stories?select=topic,prompt,story_sources(url,label)&id=eq.${story_id}`);
  assert.deepEqual([shown.topic, shown.prompt, shown.story_sources.length], ["Creative", prompt, 2]);
  assert.equal((await call("GET", "/rest/v1/story_sources?select=quote")).status, 403, "quotes are for moderators");
  assert.equal((await call("GET", "/rest/v1/stories?select=requested_by")).status, 403);
  assert.equal((await rpc("submit_story", story({ p_url: "https://npr.org/c", p_title: "Pretending to be creative", p_topic: "Creative" }), users.rep.token)).status, 400, "no ordinary story in Creative");
});

test("Digs have their own section, kind of run and line in the visitor counts", async () => {
  const digs = { ...story({ p_url: "https://data.cityofnewyork.us/x?rats=2026-12", p_title: "New Yorkers reported 18,815 rat sightings in a year" }), p_topic: "Digs" };
  const filed = await rpc("submit_ai_story", digs, be.serviceKey);
  assert.equal(filed.status, 200, JSON.stringify(filed.body));
  assert.equal((await rpc("submit_ai_story", digs, be.serviceKey)).status, 409, "the same numbers are not filed again next week");
  const { rows: [s] } = await be.db.query(`select s.topic, s.status, src.trusted from stories s join sources src on src.id = s.source_id where s.id = ${Number(filed.body)}`);
  assert.deepEqual(s, { topic: "Digs", status: "pending_review", trusted: true });
  assert.equal((await call("POST", "/rest/v1/pipeline_runs", { kind: "digs" }, be.serviceKey)).status, 201);
  await rpc("count_view", { p_path: "/topic/digs", p_source: "direct" });
  assert.equal((await be.db.query("select count(*)::int n from page_views where page = '/topic/digs'")).rows[0].n, 1);
  await be.db.query(`delete from stories where id = ${Number(filed.body)}; `);
  await be.db.query("delete from page_views where page = '/topic/digs'");
});

test("creative research doesn't use up the news budget", async () => {
  const before = (await rpc("ai_tokens_this_month", {}, be.serviceKey)).body;
  await call("POST", "/rest/v1/ai_usage", { purpose: "creative-search", model: "m", input_tokens: 90000, output_tokens: 1 }, be.serviceKey);
  assert.equal((await rpc("ai_tokens_this_month", {}, be.serviceKey)).body, before);
});

test("tables give each role only what it needs", async () => {
  const { rows } = await be.db.query(`
    select r.rolname || ' ' || c.relname || ' ' || string_agg(p, ',' order by p) as line
      from pg_class c cross join (values ('anon'), ('authenticated')) r(rolname) cross join unnest(array['SELECT','INSERT','UPDATE','DELETE']) p
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_any_column_privilege(r.rolname, c.oid, case p when 'DELETE' then 'SELECT' else p end)
       and (p <> 'DELETE' or has_table_privilege(r.rolname, c.oid, p))
     group by r.rolname, c.relname order by 1`);
  assert.deepEqual(rows.map((r) => r.line), [
    "anon figures SELECT", "anon headlines SELECT", "anon profiles SELECT", "anon sources SELECT", "anon stories SELECT", "anon story_sources SELECT",
    "authenticated figures SELECT", "authenticated headlines SELECT", "authenticated profiles SELECT,UPDATE",
    "authenticated reporter_applications INSERT,SELECT", "authenticated sources SELECT", "authenticated stories SELECT", "authenticated story_sources SELECT",
    "authenticated verifications SELECT", "authenticated votes DELETE,INSERT,SELECT,UPDATE",
  ]);
});

test("worker tables are server-only", async () => {
  const row = { purpose: "t", model: "m", input_tokens: 5, output_tokens: 6 };
  assert.equal((await call("POST", "/rest/v1/ai_usage", row, users.admin.token)).status, 403);
  assert.equal((await call("POST", "/rest/v1/ai_usage", row, be.serviceKey)).status, 201);
  assert.equal((await rpc("ai_tokens_this_month", {}, be.serviceKey)).body, 11);
  assert.equal((await rpc("ai_tokens_this_month", {}, users.reader.token)).status, 403);
  assert.equal((await call("GET", "/rest/v1/pipeline_runs?select=id")).status, 403);
});

test("ended stories can be read in the archive, but not voted on or taken-down ones", async () => {
  const add = async (name, hours, status = "published") => {
    const { rows: [{ id }] } = await be.db.query(
      `insert into stories (author_id, source_id, source_url, title, summary, status, content_hash, published_at, topic)
       values ($1, match_source('https://who.int/'), 'https://who.int/arc-' || $2::text, 'Archive walrus ' || $2::text, 'A summary that is long enough.', $4::story_status, $2, now() - $3 * interval '1 hour', 'Health') returning id`, [users.rep.id, name, hours, status]);
    await be.db.query("insert into figures (story_id, kind, chart_spec, data) values ($1, 'comparison', $2, $3)", [id, JSON.stringify(SPEC), JSON.stringify([{ a: "x", b: 5 }])]);
    return id;
  };
  const ended = await add("ended", 200), now = await add("now", 1), down = await add("down", 200, "rejected"), waiting = await add("waiting", 200, "pending_review");
  const read = async (id) => (await rpc("published_story", { p_story: id })).body;
  assert.equal(await publicStory(ended), undefined, "not in the ordinary lists");
  const shown = await read(ended);
  assert.deepEqual([shown.live, shown.title, shown.figures[0].data, shown.profiles.display_name, shown.sources.name], [false, "Archive walrus ended", [{ a: "x", b: 5 }], "rep", "World Health Organization"]);
  assert.ok(!("source_excerpt" in shown) && !("review_note" in shown) && !("author_id" in shown), "no private fields");
  assert.equal((await read(now)).live, true);
  for (const id of [down, waiting, 99999]) assert.equal(await read(id), null);

  const list = async (args = {}) => (await rpc("archived_stories", { p_topic: "Health", ...args })).body.map((s) => s.id);
  assert.deepEqual(await list(), [ended]);
  assert.deepEqual(await list({ p_offset: 1 }), []);
  assert.deepEqual(await list({ p_topic: "Sport" }), []);
  const found = (await rpc("search_all_stories", { p_query: "walrus" })).body;
  assert.deepEqual(found.map((s) => [s.id, s.live]), [[now, true], [ended, false]]);
  const addresses = (await rpc("story_addresses", {})).body.map((s) => s.id);
  assert.ok(addresses.includes(ended) && !addresses.includes(down));
  assert.equal((await call("POST", "/rest/v1/votes", { user_id: users.reader.id, story_id: ended, value: 1 }, users.reader.token)).status, 403);
  const { rows: [open] } = await be.db.query(`select has_function_privilege('anon', 'story_json(stories, boolean)', 'execute') or has_function_privilege('authenticated', 'column_json(columns, boolean)', 'execute') as helpers`);
  assert.equal(open.helpers, false, "the helpers are private");
});

test("columns: invited writers only, one a week, and a moderator approves", async () => {
  const body = "Rice prices tell a longer story than one month can. ".repeat(8);
  const col = (o = {}) => ({ p_title: "What rice prices really tell us", p_body: `${body}\n\n## A closer look\n\n${body}`, p_url: "https://www.fao.org/prices", p_kind: "comparison", p_spec: SPEC, p_data: [{ a: "x", b: 5 }], ...o });
  const t = users.rep.token;
  assert.equal((await rpc("submit_column", col(), t)).status, 403, "not invited yet");
  for (const who of ["rep", "mod", "reader"]) assert.equal((await rpc("set_columnist", { p_user: users.rep.id, p_on: true }, users[who].token)).status, 403, who);
  assert.equal((await rpc("set_columnist", { p_user: users.rep.id, p_on: true }, users.admin.token)).status, 204);
  assert.deepEqual((await rpc("my_columnist", {}, t)).body, { handle: "rep", bio: "" });
  assert.deepEqual((await rpc("active_columnists", {}, users.admin.token)).body, [users.rep.id]);
  assert.deepEqual((await rpc("active_columnists", {}, users.reader.token)).body, []);
  assert.equal((await rpc("set_columnist_bio", { p_bio: " Writes about food. " }, t)).status, 204);
  assert.equal((await rpc("set_columnist_bio", { p_bio: "Me too" }, users.reader.token)).status, 403);

  assert.equal((await rpc("submit_column", col({ p_body: "Too short." }), t)).status, 400);
  assert.equal((await rpc("submit_column", col({ p_url: "https://evil.example\\@un.org/a" }), t)).status, 400);
  assert.equal((await rpc("submit_column", col({ p_spec: { ...SPEC, data: { url: "https://evil.example" } } }), t)).status, 400);
  const { body: id } = await rpc("submit_column", col(), t);
  assert.match((await rpc("submit_column", col(), t)).body.message, /one column a week/);
  const read = async () => (await rpc("published_column", { p_column: id })).body;
  assert.equal(await read(), null, "hidden until approved");
  assert.equal((await rpc("record_column_check", { p_column: id, p_note: "x" }, users.admin.token)).status, 403);
  assert.equal((await rpc("record_column_check", { p_column: id, p_note: "All numbers found." }, be.serviceKey)).status, 204);

  const decide = (p_decision, p_feedback, who = "mod", p_revision = null) => rpc("review_column", { p_column: id, p_decision, p_feedback: p_feedback ?? null, p_revision }, users[who].token);
  for (const who of ["rep", "reader"]) {
    assert.equal((await rpc("column_queue", {}, users[who].token)).status, 403, who);
    assert.equal((await decide("publish", null, who)).status, 403, who);
  }
  const [item] = (await rpc("column_queue", {}, users.mod.token)).body;
  assert.deepEqual([item.id, item.check_note, item.is_own], [id, "All numbers found.", false]);
  assert.equal((await decide("changes", "short")).status, 400);
  assert.equal((await decide("changes", "Please name the countries.")).status, 204);
  assert.equal((await rpc("my_column", { p_column: id }, t)).body.feedback, "Please name the countries.");
  assert.equal((await rpc("my_column", { p_column: id }, users.reader.token)).body, null);
  assert.equal((await rpc("submit_column", { ...col({ p_title: "What rice prices tell Asia" }), p_column: id }, t)).body, id, "fixing is not a new column");
  assert.equal((await decide("publish", null, "mod", 1)).status, 400, "an old version");
  assert.equal((await decide("publish", null, "mod", 2)).status, 204);
  assert.equal((await read()).revision, 2, "a corrected column gets a new picture");
  assert.ok((await rpc("column_addresses", {})).body.some((c) => c.id === id && c.published_at), "search engines can find it");

  const shown = await read();
  assert.deepEqual([shown.title, shown.writer], ["What rice prices tell Asia", { handle: "rep", name: "rep", bio: "Writes about food." }]);
  assert.ok(!("feedback" in shown) && !("check_note" in shown));
  const [listed] = (await rpc("published_columns", {})).body;
  assert.ok(listed.body === null && listed.intro.length <= 260 && !listed.intro.includes("##"));

  assert.notEqual((await rpc("follow_writer", { p_handle: "rep", p_on: true })).status, 204, "guests can't follow");
  assert.equal((await rpc("follow_writer", { p_handle: "rep", p_on: true }, users.reader.token)).status, 204);
  assert.equal((await rpc("follow_writer", { p_handle: "rep", p_on: true }, t)).status, 400, "not yourself");
  const w = (await rpc("writer", { p_handle: "rep" }, users.reader.token)).body;
  assert.deepEqual([w.followers, w.following, w.is_me], [1, true, false]);
  assert.equal((await rpc("writer", { p_handle: "rep" })).body.following, false);
  assert.equal((await rpc("published_columns", { p_following: true }, users.reader.token)).body.length, 1);
  assert.equal((await rpc("published_columns", { p_following: true }, users.mod.token)).body.length, 0);

  // In plain text: no figure, and a source only if there is one. Half a figure is refused, and so is a figure without a source.
  await be.db.query("update columns set created_at = now() - interval '8 days' where id = $1", [id]);
  const plain = (o = {}) => col({ p_title: "What I learned at the market", p_kind: null, p_spec: null, p_data: null, p_url: null, ...o });
  for (const half of [{ p_kind: "comparison" }, { p_spec: SPEC }, { p_data: [{ a: "x", b: 5 }] }, { p_url: "javascript:alert(1)" }]) assert.equal((await rpc("submit_column", plain(half), t)).status, 400, JSON.stringify(half));
  assert.equal((await rpc("submit_column", col({ p_url: null }), t)).status, 400, "a figure needs its source");
  const { body: text } = await rpc("submit_column", plain(), t);
  const readText = async () => (await rpc("published_column", { p_column: text })).body;
  assert.equal(await readText(), null, "plain text waits for approval too");
  const [waiting] = (await rpc("column_queue", {}, users.mod.token)).body;
  assert.deepEqual([waiting.id, waiting.kind, waiting.source_url, waiting.source_trusted, waiting.check_note], [text, null, null, false, null]);
  assert.equal((await rpc("review_column", { p_column: text, p_decision: "publish" }, t)).status, 403);
  assert.equal((await rpc("review_column", { p_column: text, p_decision: "changes", p_feedback: "Please add a figure." }, users.mod.token)).status, 204);
  assert.equal((await rpc("my_column", { p_column: text }, t)).body.kind, null);
  assert.equal((await rpc("submit_column", { ...col(), p_column: text }, t)).body, text, "a fix can add a figure");
  assert.equal((await rpc("review_column", { p_column: text, p_decision: "changes", p_feedback: "Better without it." }, users.mod.token)).status, 204);
  assert.equal((await rpc("submit_column", { ...plain(), p_column: text }, t)).body, text, "or take it out");
  assert.equal((await rpc("review_column", { p_column: text, p_decision: "publish" }, users.mod.token)).status, 204);
  assert.deepEqual([(await readText()).figure, (await readText()).source_url], [null, null]);
  assert.equal((await rpc("review_column", { p_column: text, p_decision: "reject", p_feedback: "End of this test." }, users.mod.token)).status, 204);

  assert.equal((await rpc("set_columnist", { p_user: users.rep.id, p_on: false }, users.admin.token)).status, 204);
  assert.equal((await rpc("submit_column", col(), t)).status, 403, "stopped");
  assert.ok(await read(), "but the published column stays");
  assert.equal((await decide("reject", "The source withdrew its numbers.")).status, 204);
  assert.equal(await read(), null, "taken down");
  for (const table of ["columns", "columnists", "follows", "page_views"]) assert.equal((await call("GET", `/rest/v1/${table}?select=*`, null, users.admin.token)).status, 403, table);
});

test("visitor counts: totals only, real pages only, for admins only", async () => {
  await be.db.query("delete from page_views");
  const see = (p_path, p_source = "direct") => rpc("count_view", { p_path, p_source });
  const story = (await rpc("story_addresses", {})).body[0].id;
  for (const p of ["/", "/", `/story/${story}`, "/story/99999", "/story/12abc", "/wp-login.php", "/random", "/by/nobody", "/by/piebook-ai"]) assert.equal((await see(p)).status, 204, p);
  await see("/", "inside");
  await see("/", "<script>");
  const { rows } = await be.db.query("select page, source, views from page_views order by page, source");
  assert.deepEqual(rows, [
    { page: "/", source: "direct", views: 2 }, { page: "/", source: "inside", views: 1 }, { page: "/by/piebook-ai", source: "direct", views: 1 }, { page: `/story/${story}`, source: "direct", views: 1 }, { page: "other", source: "direct", views: 2 },
  ]);
  for (const who of ["mod", "rep", "reader"]) assert.equal((await rpc("reader_stats", {}, users[who].token)).status, 403, who);
  const { body } = await rpc("reader_stats", { p_days: 7 }, users.admin.token);
  assert.equal(body.days.length, 7);
  assert.deepEqual([body.days[6].views, body.days[6].visits, body.pages[0].page, body.sources[0]], [7, 6, "/", { source: "direct", visits: 6 }]);
  assert.ok(body.pages.find((p) => p.page.startsWith("/story/")).title);
});

test("everyone who publishes has a page and can be followed; readers have none", async () => {
  const page = async (h, token) => (await rpc("writer", { p_handle: h }, token)).body;
  const { rows } = await be.db.query("select display_name, handle from profiles order by display_name");
  const handles = Object.fromEntries(rows.map((r) => [r.display_name, r.handle]));
  assert.equal(handles["PieBook AI"], "piebook-ai");
  assert.equal(handles.rep, "rep");
  assert.equal(handles.mod, null, "moderators don't publish");
  assert.equal(handles.New, null, "readers have no page");
  assert.equal(await page("admin"), null, "an admin who has published nothing stays private");

  const rep = await page("rep");
  assert.deepEqual([rep.is_ai, rep.is_reporter, rep.models, rep.stories > 0], [false, true, [], true]);
  const wall = (await rpc("writer_stories", { p_handle: "rep" })).body;
  assert.equal(wall.length, Math.min(rep.stories, 20));
  assert.ok(wall.every((s) => s.profiles.handle === "rep" && !("review_note" in s)));
  assert.ok(wall.some((s) => !s.live) && wall.some((s) => s.live), "ended stories stay on the wall");
  assert.deepEqual((await rpc("writer_addresses", {})).body.filter((h) => ["admin", "mod"].includes(h)), []);

  const t = users.reader.token;
  for (const h of ["piebook-ai", "rep"]) assert.equal((await rpc("follow_writer", { p_handle: h, p_on: true }, t)).status, 204, h);
  assert.equal((await rpc("follow_writer", { p_handle: "admin", p_on: true }, t)).status, 400, "no page, no follow");
  assert.deepEqual((await rpc("followed_writers", {}, t)).body.map((w) => [w.handle, w.is_ai]), [["piebook-ai", true], ["rep", false]]);
  const both = (await rpc("followed_stories", { p_limit: 50 }, t)).body;
  assert.deepEqual([...new Set(both.map((s) => s.profiles.handle))].sort(), ["piebook-ai", "rep"]);
  await rpc("follow_writer", { p_handle: "piebook-ai", p_on: false }, t);
  assert.ok((await rpc("followed_stories", { p_limit: 50 }, t)).body.every((s) => s.profiles.handle === "rep"), "each is followed separately");
  assert.equal((await rpc("followed_stories", {})).status, 403, "guests have no list");
});

test("writers choose their nickname and address, but can't pose as someone else", async () => {
  const save = (o = {}, who = "rep") => rpc("save_my_page", { p_name: "Rina Reports", p_handle: "rina", p_bio: "Trade and food.", ...o }, users[who].token);
  assert.equal((await save({}, "reader")).status, 403);
  assert.equal((await rpc("my_page", {}, users.reader.token)).body, null);
  for (const bad of [{ p_name: "PieBook AI" }, { p_name: "Pie-Book News" }, { p_name: "x" }, { p_handle: "piebook-ai" }, { p_handle: "pie-book-team" }, { p_handle: "Not OK" }, { p_handle: "a/../b" }, { p_bio: "x".repeat(401) }]) {
    assert.equal((await save(bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal((await save()).status, 204);
  assert.deepEqual((await rpc("my_page", {}, users.rep.token)).body, { name: "Rina Reports", handle: "rina", bio: "Trade and food.", public: true });
  assert.equal((await rpc("writer", { p_handle: "rep" })).body, null, "the old address stops working");
  assert.equal((await rpc("writer", { p_handle: "rina" })).body.followers, 1, "followers stay");
  // The direct way in is guarded too.
  const rename = (display_name, who) => call("PATCH", `/rest/v1/profiles?id=eq.${users[who].id}`, { display_name }, users[who].token);
  assert.equal((await rename("rina  reports", "reader")).status, 400);
  assert.equal((await rename("PIEBOOK", "reader")).status, 400);
  assert.equal((await rename("Quiet Reader", "reader")).status, 204);
  for (const part of [{ handle: "rina-2" }, { bio: "x" }]) assert.equal((await call("PATCH", `/rest/v1/profiles?id=eq.${users.rep.id}`, part, users.rep.token)).status, 403);
});

test("admins name the AI, and hide its model or provider if they want", async () => {
  const save = (o = {}, who = "admin") => rpc("save_ai_page", { p_name: "Chart Bot", p_handle: "chart-bot", p_bio: "Automated.", p_show_model: true, p_show_provider: true, ...o }, users[who].token);
  for (const who of ["mod", "rep", "reader"]) {
    assert.equal((await save({}, who)).status, 403, who);
    assert.equal((await rpc("ai_page_settings", {}, users[who].token)).body, null, who);
    assert.equal((await rpc("report_ai_model", { p_model: "x", p_provider: "y" }, users[who].token)).status, 403, who);
  }
  await be.db.query("delete from ai_models");
  await be.db.query("insert into ai_models (model) values ('openai/gpt-oss-120b')");
  assert.equal((await rpc("report_ai_model", { p_model: "openai/gpt-oss-120b", p_provider: "Groq" }, be.serviceKey)).status, 204);
  assert.equal((await save({ p_name: "Rina Reports" })).status, 400, "not a real writer's name");
  assert.equal((await save()).status, 204);
  const seen = async () => (await rpc("writer", { p_handle: "chart-bot" })).body;
  const full = await seen();
  assert.deepEqual([full.name, full.is_ai, full.models], ["Chart Bot", true, [{ model: "openai/gpt-oss-120b", provider: "Groq" }]]);
  await save({ p_show_model: false });
  assert.deepEqual((await seen()).models, [{ model: null, provider: "Groq" }]);
  await save({ p_show_model: false, p_show_provider: false });
  const hidden = await seen();
  assert.deepEqual([hidden.models, hidden.is_ai], [[], true], "still says it is automated");
  assert.ok(!JSON.stringify(hidden).includes("Groq"));
  for (const table of ["ai_models", "ai_page"]) assert.equal((await call("GET", `/rest/v1/${table}?select=*`)).status, 403, table);
  await save({ p_name: "PieBook AI", p_handle: "piebook-ai" });
});

test("every decision is recorded once, and nobody can rewrite the record", async () => {
  const log = async (body = {}, token = users.admin.token) => (await rpc("activity_list", body, token)).body;
  const { body: before } = await rpc("activity_list", { p_limit: 1 }, users.admin.token);
  const since = async (body, token) => (await log(body, token)).filter((a) => a.id > (before[0]?.id ?? 0));

  // A new person applies, is approved, becomes a moderator, is invited and stopped.
  const { body: { user: { id }, access_token: token } } = await call("POST", "/auth/v1/signup", { email: "log@test.invalid", password: "test-password", data: { display_name: "Logan" } });
  await call("POST", "/rest/v1/reporter_applications", { user_id: id, full_name: "Logan L", statement: "I would like to report on trade figures." }, token);
  const { rows: [{ id: application }] } = await be.db.query("select id from reporter_applications where user_id = $1", [id]);
  assert.equal((await rpc("review_reporter_application", { application_id: application, approve: true, note: "Welcome" }, users.admin.token)).status, 204);
  const { body: storyId } = await rpc("submit_story", story({ p_url: "https://www.bbc.com/news/log", p_title: "Lanterns sold in the harbour towns" }), token);
  assert.equal((await rpc("review_story", { p_story: storyId, p_decision: "changes", p_feedback: "Please name the towns." }, users.mod.token)).status, 204);
  assert.equal((await rpc("review_story", { p_story: storyId, p_decision: "publish" }, users.mod.token)).status, 204);
  assert.equal((await rpc("review_story", { p_story: storyId, p_decision: "reject", p_feedback: "The source was withdrawn." }, users.admin.token)).status, 204);
  assert.equal((await rpc("set_columnist", { p_user: id, p_on: true }, users.admin.token)).status, 204);
  assert.equal((await rpc("set_columnist", { p_user: id, p_on: true }, users.admin.token)).status, 204);
  assert.equal((await rpc("set_columnist", { p_user: id, p_on: false }, users.admin.token)).status, 204);
  assert.equal((await rpc("set_user_role", { target: id, new_role: "reader" }, users.admin.token)).status, 204);

  const mine = await since({ p_person: id });
  assert.deepEqual(mine.map((a) => a.action), ["role", "columns_off", "columns_on", "story_reject", "story_publish", "story_changes", "application_approve"], "newest first, each once");
  assert.deepEqual(mine[0].detail, { from: "reporter", to: "reader" });
  assert.deepEqual([mine[3].detail, mine[4].detail], [{ taken_down: true }, {}], "taking down is told apart from rejecting");
  assert.deepEqual([mine[5].actor, mine[5].person, mine[5].title, mine[5].note, mine[5].published], ["mod", "Logan", "Lanterns sold in the harbour towns", "Please name the towns.", false]);

  // Moderators see stories and columns, without anyone's id. Everyone else sees nothing.
  const team = await since({}, users.mod.token);
  assert.deepEqual(team.map((a) => a.action), ["story_reject", "story_publish", "story_changes"]);
  assert.ok(team.every((a) => a.person_id === null && a.actor_id === null));
  assert.deepEqual((await since({ p_mine: true }, users.mod.token)).length, 2);
  assert.deepEqual(await since({ p_show: "people" }, users.mod.token), []);
  assert.deepEqual((await since({ p_show: "reviews" })).map((a) => a.id), team.map((a) => a.id), "admins can ask for the same list");
  assert.equal((await rpc("activity_list", { p_person: id }, users.mod.token)).status, 403);
  assert.equal((await rpc("activity_list", {}, users.reader.token)).status, 403);
  assert.equal((await rpc("activity_list", {})).status, 403);
  assert.equal((await rpc("activity_list", { p_before: mine[5].id, p_person: id }, users.admin.token)).body.length, 1, "older pages go on from there");

  for (const t of [users.admin.token, users.mod.token, be.anonKey]) {
    assert.equal((await call("GET", "/rest/v1/activity?select=id", undefined, t)).status, 403);
    assert.equal((await call("DELETE", `/rest/v1/activity?id=eq.${mine[0].id}`, undefined, t)).status, 403);
    assert.equal((await rpc("log_activity", { p_action: "ai_page", p_item: null, p_person: null, p_title: null, p_note: null }, t)).status, 403);
  }
  // The numbers built on it.
  assert.deepEqual((await rpc("my_numbers", {}, token)).body, { score: 0, decided: 1, first_time: 0 });
  assert.equal(typeof (await rpc("usual_wait", {}, users.mod.token)).body, "number");
  assert.equal((await rpc("usual_wait", {}, users.reader.token)).status, 403);

  // Someone who leaves takes their name along. What was decided stays.
  await be.db.query("delete from stories where author_id = $1", [id]);
  await be.db.query("delete from auth.users where id = $1", [id]);
  await be.db.query("delete from profiles where id = $1", [id]);
  assert.ok((await since({})).every((a) => a.person !== "Logan"));
});

test("running the activity update again changes nothing", async () => {
  const count = async () => Number((await be.db.query("select count(*) as n from activity")).rows[0].n);
  const before = await count();
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync(new URL("../../supabase/migrations/0016_activity.sql", import.meta.url), "utf8");
  await be.db.exec(sql);
  assert.equal(await count(), before);
  // On a site that already has reviews, the first run fills in the past, in order.
  await be.db.exec("delete from activity");
  await be.db.exec(sql);
  const { rows } = await be.db.query("select a.id, a.at, a.action from activity a order by a.id");
  assert.equal(rows.length, Number((await be.db.query("select (select count(*) from reviews) + (select count(*) from reporter_applications where status <> 'pending') as n")).rows[0].n));
  assert.ok(rows.every((r, i) => !i || r.at >= rows[i - 1].at));
});

test("readers guess a number before they see it", async () => {
  const { rows: [{ id: story }] } = await be.db.query(`insert into stories (author_id, source_url, title, summary, status, content_hash, published_at)
    values ($1, 'https://example.com/guess', 'Rice costs 12% more than a year ago', 'A summary with the answer in it: 12%.', 'published', 'guess', now()) returning id`, [users.rep.id]);
  await be.db.query("insert into figures (story_id, kind, chart_spec, data) values ($1, 'comparison', $2, $3)", [story, SPEC, JSON.stringify([{ x: "Rice", y: 12 }, { x: "Oil", y: 9 }])]);
  const today = new Date().toISOString().slice(0, 10);
  const ask = (o = {}, token = users.mod.token) => rpc("save_guess", { p_story: story, p_question: "How much more does rice cost than a year ago?", p_answer: 12, p_low: 0, p_high: 50, p_step: 1, p_unit: "%", p_day: today, ...o }, token);

  for (const token of [users.reader.token, users.rep.token, be.anonKey]) assert.equal((await ask({}, token)).status, 403);
  for (const [bad, why] of [[{ p_answer: 13 }, "not in the figure"], [{ p_low: 20 }, "answer off the slider"], [{ p_step: 0.1 }, "too many steps"], [{ p_step: 0 }, "no step"], [{ p_step: 3 }, "an uneven end"],
    [{ p_question: "Rice?" }, "too short"], [{ p_day: "2020-01-01" }, "in the past"], [{ p_story: 999999 }, "no such story"]]) assert.ok((await ask(bad)).status >= 400, why);
  const { status, body: id } = await ask();
  assert.equal(status, 200);
  assert.equal((await ask()).status, 409, "one question a story");

  const open = (await rpc("current_guess", {})).body;
  assert.deepEqual([open.id, open.story_id, open.high], [id, story, 50]);
  assert.deepEqual(Object.keys((await rpc("guess_question", { p_id: id })).body).sort(), ["day", "high", "id", "low", "question", "step", "unit"], "nothing gives the answer away");
  assert.deepEqual((await rpc("past_guesses", {})).body, [], "today's question is not among the old ones");

  for (const value of [-1, 51, "NaN"]) assert.ok((await rpc("make_guess", { p_id: id, p_value: value })).status >= 400, String(value));
  let r = await rpc("make_guess", { p_id: id, p_value: 30 });
  assert.deepEqual(r.body, { answer: 12, counts: null, story: { id: story, title: "Rice costs 12% more than a year ago" } });
  for (let i = 0; i < 18; i++) await rpc("make_guess", { p_id: id, p_value: 40 });
  assert.equal((await rpc("make_guess", { p_id: id })).body.counts, null, "19 guesses stay hidden, and looking doesn't count");
  r = await rpc("make_guess", { p_id: id, p_value: 5 });
  assert.deepEqual(r.body.counts, { 5: 1, 30: 1, 40: 18 });

  for (const table of ["guesses", "guess_counts", "reader_months"]) for (const token of [be.anonKey, users.reader.token, users.admin.token]) {
    assert.equal((await call("GET", `/rest/v1/${table}?select=*`, undefined, token)).status, 403, table);
  }
  assert.equal((await rpc("guess_list", {}, users.reader.token)).status, 403);
  const [mine] = (await rpc("guess_list", {}, users.mod.token)).body;
  assert.deepEqual([mine.answer, mine.guesses, mine.published], [12, 20, true]);

  // A week later it is over, and the answers can be shown.
  await be.db.query("update guesses set day = current_date - 8");
  assert.equal((await rpc("current_guess", {})).body, null);
  assert.equal((await rpc("past_guesses", {})).body[0].answer, 12);
  assert.equal((await rpc("make_guess", { p_id: id, p_value: 5 })).status, 200, "a shared link still works");
  await be.db.query("update guesses set day = current_date + 1");
  assert.equal((await rpc("guess_question", { p_id: id })).body, null, "tomorrow's question is not out yet");
  await be.db.query("update guesses set day = current_date");
  await be.db.query("update stories set status = 'rejected' where id = $1", [story]);
  assert.equal((await rpc("current_guess", {})).body, null);
  assert.ok((await rpc("make_guess", { p_id: id, p_value: 5 })).status >= 400, "a story that was taken down");

  assert.equal((await rpc("remove_guess", { p_id: id }, users.reader.token)).status, 403);
  assert.equal((await rpc("remove_guess", { p_id: id }, users.mod.token)).status, 204);
  await be.db.query("delete from stories where id = $1", [story]);
});

test("readers are counted by month, without knowing who they are", async () => {
  await rpc("count_reader", {});
  await rpc("count_reader", {});
  await rpc("count_reader", { p_again: true });
  assert.deepEqual((await rpc("monthly_readers", {}, users.admin.token)).body.map((m) => [m.readers, m.returned]), [[2, 1]]);
  for (const token of [be.anonKey, users.reader.token, users.mod.token]) assert.equal((await rpc("monthly_readers", {}, token)).status, 403);
  for (const p_path of ["/weather", "/bangladesh", "/guess", "/guess/3"]) await rpc("count_view", { p_path, p_source: "social" });
  const { rows } = await be.db.query("select page, views from page_views where source = 'social' and page in ('/weather', '/bangladesh', '/guess') order by page");
  assert.deepEqual(rows, [{ page: "/bangladesh", views: 1 }, { page: "/guess", views: 2 }, { page: "/weather", views: 1 }]);
});

test("running the guesses update again changes nothing", async () => {
  const { readFileSync } = await import("node:fs");
  await be.db.exec(readFileSync(new URL("../../supabase/migrations/0017_guesses_and_readers.sql", import.meta.url), "utf8"));
  assert.equal((await rpc("monthly_readers", {}, users.admin.token)).body.length, 1);
});

test("a moderator's question that can go over the free AI limit waits for an admin", async () => {
  await be.db.query("delete from ai_usage"); await be.db.query("update creative_prompts set status = 'cancelled'");
  const day = async (n) => (await be.db.query("select (current_date + $1::int)::text d", [n])).rows[0].d;
  const ask = async (n, who = "mod", more = {}) => (await rpc("ask_creative", { p_prompt: `Which animals kill the most people, ${n}?`, p_day: n === null ? null : await day(n), ...more }, users[who].token));
  const list = async (who = "admin") => (await rpc("creative_prompt_list", {}, users[who].token)).body;
  const next = async () => (await rpc("next_creative_prompt", {}, be.serviceKey)).body;
  const use = (tokens, purpose = "analyze") => be.db.query("insert into ai_usage (purpose, model, input_tokens, output_tokens) values ($2, 'big', $1, 0)", [tokens, purpose]);
  for (const who of ["rep", "reader"]) assert.equal((await ask(0, who)).status, 403, who);

  // Inside the limit: booked at once.
  assert.deepEqual((await ask(0)).body, { status: "waiting", day: await day(0), reason: null });
  // A second one on the same day, or a third in five days: up to the admin.
  let r = (await ask(0)).body;
  assert.equal(r.status, "asking"); assert.match(r.reason, /more than 2 creative stories in 5 days/);
  assert.equal((await rpc("creative_asking", {}, users.admin.token)).body, 1);
  assert.equal((await rpc("creative_asking", {}, users.mod.token)).body, 0, "only counted for admins");
  assert.equal((await next())[0].id, (await list()).find((c) => c.status === "waiting").id);
  const [held] = (await list()).filter((c) => c.status === "asking");

  // Nobody but an admin can let it through.
  for (const who of ["mod", "rep", "reader"]) assert.equal((await rpc("decide_creative", { p_id: held.id, p_allow: true }, users[who].token)).status, 403, who);
  assert.equal((await rpc("update_creative", { p_id: held.id, p_prompt: "Slip through as another question?", p_day: await day(6) }, users.mod.token)).status, 400);
  assert.equal((await call("PATCH", `/rest/v1/creative_prompts?id=eq.${held.id}`, { status: "waiting" }, users.mod.token)).status, 403);
  assert.equal((await rpc("decide_creative", { p_id: held.id, p_allow: true }, users.admin.token)).body, await day(0));
  assert.equal((await rpc("decide_creative", { p_id: held.id, p_allow: true }, users.admin.token)).status, 400, "only once");
  assert.equal((await rpc("update_creative", { p_id: held.id, p_prompt: "Now something quite different?", p_day: await day(0) }, users.mod.token)).status, 400, "permission was for that question");
  assert.equal((await rpc("cancel_creative", { p_id: held.id }, users.mod.token)).status, 204);

  // A refusal says why.
  await ask(0);
  const again = (await list()).find((c) => c.status === "asking");
  await rpc("decide_creative", { p_id: again.id, p_allow: false, p_note: "Next week, please" }, users.admin.token);
  assert.deepEqual((await list("mod")).filter((c) => c.id === again.id).map((c) => [c.status, c.error, c.allowed]), [["refused", "Next week, please", false]]);

  // A busy day: 145,000 tokens gone leaves no safe room for 20,000 more.
  await be.db.query("update creative_prompts set status = 'cancelled'");
  await use(145000); await use(90000, "creative-write");
  r = (await ask(0)).body;
  assert.equal(r.status, "asking"); assert.match(r.reason, /255,000 of its 200,000 free tokens/);
  assert.equal((await ask(10)).body.status, "waiting", "an average day has room");
  assert.equal((await ask(1, "admin")).body.status, "waiting");
  // Admins are warned, and may go on.
  assert.equal((await ask(0, "admin")).body.status, "confirm");
  assert.ok(!(await list()).some((c) => c.is_own && c.run_on === r.day), "nothing is saved until they are sure");
  assert.equal((await ask(0, "admin", { p_sure: true })).body.status, "waiting");
  assert.equal((await ask(0, "mod", { p_sure: true })).body.status, "asking", "a moderator can't be sure for them");
  assert.equal((await next()).length, 1, "allowed by the admin, so it runs on a busy day");

  // One booked in time still waits when the day turns out busy, and three open requests are enough.
  await be.db.query("update creative_prompts set status = 'cancelled'"); await be.db.query("delete from ai_usage");
  assert.equal((await ask(0)).body.status, "waiting");
  await use(150000);
  assert.deepEqual(await next(), []);
  assert.equal((await list()).find((c) => c.status === "waiting").held, true);
  for (let i = 0; i < 3; i++) assert.equal((await ask(0)).status, 200);
  assert.match((await ask(0)).body.message, /Three of your questions/);
  assert.equal((await rpc("request_creative", { p_prompt: "The older way to ask, on a busy day", p_day: null }, users.mod.token)).status, 200, "a later day has room");
  for (const fn of ["creative_over_limit", "ai_tokens_on"]) assert.equal((await rpc(fn, { p_day: await day(0) }, users.mod.token)).status, 403, fn);
  await be.db.query("delete from ai_usage"); await be.db.query("update creative_prompts set status = 'cancelled'");
});

test("nothing a writer makes appears without a moderator's or admin's approval", async () => {
  // Only the two review functions can publish, so a new way in would show up here.
  const { rows } = await be.db.query(`select proname from pg_proc where pronamespace = 'public'::regnamespace
     and prosrc ~* '(status\\s*=[^;]*''published''[^;]*::story_status|set\\s+status\\s*=\\s*''published'')' order by 1`);
  assert.deepEqual(rows.map((r) => r.proname), ["review_column", "review_story"]);

  // The writers: a reporter, a moderator who also writes columns, and the AI's own account through the server.
  await be.db.query("update profiles set role = 'reporter', reporter_verified = true where id = $1", [users.rep.id]);
  for (const who of ["rep", "mod"]) await be.db.query("insert into columnists (user_id) values ($1) on conflict (user_id) do update set active = true", [users[who].id]);
  await be.db.query("delete from columns where author_id = any($1)", [[users.rep.id, users.mod.id]]);
  const column = (o = {}) => ({ p_title: "What a loaf of bread costs now", p_body: "Bread tells a story about a town. ".repeat(20), p_url: "https://www.bbc.com/news/bread", p_kind: "comparison", p_spec: SPEC, p_data: [{ a: "x", b: 5 }], ...o });
  const news = await rpc("submit_story", story({ p_url: "https://npr.org/bread", p_title: "Bread costs five in one small town" }), users.rep.token);
  const mine = await rpc("submit_column", column(), users.rep.token), theirs = await rpc("submit_column", column({ p_url: "https://www.bbc.com/news/bread2" }), users.mod.token);
  for (const r of [news, mine, theirs]) assert.equal(r.status, 200, JSON.stringify(r.body));
  const ai = await rpc("submit_ai_story", story({ p_url: "https://npr.org/ai-bread", p_title: "Robots bake bread in seven countries" }), be.serviceKey);
  assert.equal(ai.status, 200, JSON.stringify(ai.body));
  await rpc("record_verification", { p_story: ai.body, p_verifier: "official-data", p_passed: true, p_reasons: "" }, be.serviceKey);

  const state = async () => (await be.db.query("select (select array_agg(status::text order by id) from stories where id = any($1)) s, (select array_agg(status::text order by id) from columns where id = any($2)) c", [[news.body, ai.body], [mine.body, theirs.body]])).rows[0];
  const waiting = { s: ["pending_review", "pending_review"], c: ["pending_review", "pending_review"] };
  assert.deepEqual(await state(), waiting, "all of them wait, also when the check passed");

  // Every shortcut: approving yourself, writing the status, and asking for it while sending something in.
  assert.equal((await rpc("review_story", { p_story: news.body, p_decision: "publish" }, users.rep.token)).status, 403);
  assert.equal((await rpc("review_column", { p_column: mine.body, p_decision: "publish" }, users.rep.token)).status, 403);
  assert.equal((await rpc("review_column", { p_column: theirs.body, p_decision: "publish" }, users.mod.token)).status, 403, "moderators can't approve their own");
  for (const who of ["rep", "mod", "admin", "reader"]) for (const [table, id] of [["stories", news.body], ["columns", mine.body]]) {
    await call("PATCH", `/rest/v1/${table}?id=eq.${id}`, { status: "published", published_at: new Date().toISOString() }, users[who].token);
    await call("POST", `/rest/v1/${table}`, { author_id: users[who].id, title: "Straight onto the page", body: "x".repeat(500), summary: "Skipping everybody here.", source_url: "https://bbc.com/z", status: "published", content_hash: `z${who}`, kind: "comparison", chart_spec: SPEC, data: [] }, users[who].token);
  }
  assert.notEqual((await rpc("submit_column", { ...column(), p_status: "published" }, users.rep.token)).status, 200);
  assert.deepEqual(await state(), waiting, "nothing slipped through");
  assert.equal(Number((await be.db.query("select (select count(*) from stories where title like 'Straight onto%') + (select count(*) from columns where title like 'Straight onto%') n")).rows[0].n), 0);
  for (const fn of [["published_story", { p_story: news.body }], ["published_column", { p_column: mine.body }]]) assert.equal((await rpc(...fn)).body, null, "readers can't see it either");

  // With approval, by either of them, it appears.
  assert.equal((await rpc("review_story", { p_story: news.body, p_decision: "publish" }, users.mod.token)).status, 204);
  assert.equal((await rpc("review_column", { p_column: theirs.body, p_decision: "publish" }, users.admin.token)).status, 204);
  assert.deepEqual((await state()), { s: ["published", "pending_review"], c: ["pending_review", "published"] });
  // And once it is out, its writer can't quietly change it.
  assert.notEqual((await rpc("submit_column", column({ p_column: theirs.body, p_title: "Something else altogether now" }), users.mod.token)).status, 200);
});
