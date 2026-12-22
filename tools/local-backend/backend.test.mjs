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
  for (const name of ["admin", "rep", "reader"]) {
    const r = await call("POST", "/auth/v1/signup", { email: `${name}@test.invalid`, password: "test-password", data: { display_name: name } });
    users[name] = { id: r.body.user.id, token: r.body.access_token };
  }
  await be.db.query("update profiles set role = 'admin', reporter_verified = true where id = $1", [users.admin.id]);
});
after(() => be.close());

test("signup creates a reader who cannot promote themselves", async () => {
  const { body } = await call("GET", `/rest/v1/profiles?select=display_name,role&id=eq.${users.reader.id}`);
  assert.deepEqual(body, [{ display_name: "reader", role: "reader" }]);
  const up = await call("PATCH", `/rest/v1/profiles?id=eq.${users.reader.id}`, { role: "admin" }, users.reader.token);
  assert.equal(up.status, 403);
  assert.notEqual((await rpc("set_user_role", { target: users.reader.id, new_role: "admin" }, users.reader.token)).status, 204);
  assert.equal((await call("PATCH", `/rest/v1/profiles?id=eq.${users.reader.id}`, { display_name: "New" }, users.reader.token)).status, 204);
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

let published;
test("a submission waits, then publishes only with a passed check and a trusted source", async () => {
  const { body: id } = await rpc("submit_story", story(), users.rep.token);
  assert.equal(typeof id, "number");
  published = id;
  assert.deepEqual((await call("GET", `/rest/v1/stories?select=id&id=eq.${id}`)).body, [], "hidden from the public");
  assert.equal((await rpc("record_verification", { p_story: id, p_verifier: "ai", p_passed: false, p_reasons: "no" }, be.serviceKey)).body, "pending_review");
  assert.equal((await rpc("record_verification", { p_story: id, p_verifier: "ai", p_passed: true, p_reasons: "ok" }, be.serviceKey)).body, "published");
  const { body } = await call("GET", `/rest/v1/stories?select=id,score,sources(name),profiles!stories_author_id_fkey(display_name),figures(kind,data)&id=eq.${id}`);
  assert.deepEqual(body, [{ id, score: 0, sources: { name: "BBC News" }, profiles: { display_name: "rep" }, figures: [{ kind: "comparison", data: [{ a: "x", b: 5 }] }] }]);
  assert.equal((await call("GET", "/rest/v1/stories?select=source_excerpt")).status, 403);

  const u = await rpc("submit_story", story({ p_url: "https://unknown.example/a", p_title: "Completely unrelated fishing numbers" }), users.rep.token);
  assert.equal((await rpc("record_verification", { p_story: u.body, p_verifier: "ai", p_passed: true, p_reasons: "ok" }, be.serviceKey)).body, "pending_review");
});

test("the same link is refused; a similar title waits for an admin", async () => {
  const same = await rpc("submit_story", story({ p_url: "http://bbc.com/news/one/?utm_source=x", p_title: "Something else entirely" }), users.rep.token);
  assert.equal(same.status, 409);
  const similar = await rpc("submit_story", story({ p_url: "https://apnews.com/two", p_title: "Exports rise in three regions again" }), users.rep.token);
  assert.equal(similar.status, 200);
  assert.equal((await rpc("record_verification", { p_story: similar.body, p_verifier: "ai", p_passed: true, p_reasons: "ok." }, be.serviceKey)).body, "pending_review");
  const { body: queue } = await rpc("review_queue", {}, users.admin.token);
  assert.match(queue.find((q) => q.id === similar.body).check_reasons, /^ok\. Similar to published story #\d+: Exports rise/);
  await rpc("review_story", { p_story: similar.body, p_publish: true, p_note: null }, users.admin.token);
  const { body: [s] } = await call("GET", `/rest/v1/stories?select=status,checked_by,topic&id=eq.${similar.body}`);
  assert.deepEqual(s, { status: "published", checked_by: "editor", topic: "World" });
});

test("admin review queue publishes and rejects; rejected stories can be resubmitted", async () => {
  assert.equal((await rpc("review_queue", {}, users.rep.token)).status, 403);
  const { body: queue } = await rpc("review_queue", {}, users.admin.token);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].source_trusted, false);
  assert.equal((await rpc("review_story", { p_story: queue[0].id, p_publish: true, p_note: null }, users.rep.token)).status, 403);
  assert.equal((await rpc("review_story", { p_story: queue[0].id, p_publish: false, p_note: "Bad source" }, users.admin.token)).status, 204);
  const again = await rpc("submit_story", story({ p_url: "https://unknown.example/a", p_title: "Completely unrelated fishing numbers" }), users.rep.token);
  assert.equal(again.status, 200);
});

test("search finds published stories only", async () => {
  const ids = async (q) => (await rpc("search_stories", { p_query: q })).body.map((r) => r.id);
  assert.ok((await ids("export region")).includes(published));
  assert.deepEqual(await ids("fishing"), [], "still in review");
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
  assert.deepEqual((await call("GET", "/rest/v1/votes?select=value")).body, []);
  assert.equal((await call("POST", "/rest/v1/votes", { user_id: users.rep.id, story_id: published, value: 1 }, users.reader.token)).status, 403);
  await call("DELETE", `/rest/v1/votes?user_id=eq.${users.reader.id}&story_id=eq.${published}`, null, users.reader.token);
  assert.equal(await score(), 1);
});

test("worker tables are server-only", async () => {
  const row = { purpose: "t", model: "m", input_tokens: 5, output_tokens: 6 };
  assert.equal((await call("POST", "/rest/v1/ai_usage", row, users.admin.token)).status, 403);
  assert.equal((await call("POST", "/rest/v1/ai_usage", row, be.serviceKey)).status, 201);
  assert.equal((await rpc("ai_tokens_this_month", {}, be.serviceKey)).body, 11);
  assert.equal((await rpc("ai_tokens_this_month", {}, users.reader.token)).status, 403);
  assert.deepEqual((await call("GET", "/rest/v1/pipeline_runs?select=id")).body, []);
});
