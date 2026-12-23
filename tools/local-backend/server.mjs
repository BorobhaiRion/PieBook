// Minimal Supabase-compatible HTTP server over PGlite: the auth endpoints and the
// slice of PostgREST that PieBook uses. Development and tests only.
import { createServer } from "node:http";
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { asUser, createDb } from "./db.mjs";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw new HttpError(400, `bad identifier ${s}`);
  return `"${s}"`;
};
class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

export function makeJwt(secret) {
  const sig = (d) => createHmac("sha256", secret).update(d).digest("base64url");
  return {
    sign: (claims) => { const d = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}`; return `${d}.${sig(d)}`; },
    verify: (token) => {
      const [h, p, s] = String(token).split(".");
      if (!s || s !== sig(`${h}.${p}`)) return null;
      const c = JSON.parse(Buffer.from(p, "base64url"));
      return c.exp && c.exp < Date.now() / 1000 ? null : c;
    },
  };
}

// ---- PostgREST subset
function splitTop(s) {
  const out = []; let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

async function selectSql(tx, table, select, alias = "t0") {
  const parts = [];
  let n = 0;
  for (const raw of splitTop(select.replace(/\s+/g, ""))) {
    const m = raw.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\((.*)\)$/);
    if (!m) { parts.push(raw === "*" ? `${alias}.*` : `${alias}.${ident(raw)}`); continue; }
    const [, as, child, hint, inner] = m;
    const { rows } = await tx.query(
      `select conname, conrelid::regclass::text as src, confrelid::regclass::text as dst,
              (select attname from pg_attribute where attrelid = conrelid and attnum = conkey[1]) as src_col,
              (select attname from pg_attribute where attrelid = confrelid and attnum = confkey[1]) as dst_col
         from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace`);
    const fks = rows.filter((r) => ((r.src === table && r.dst === child) || (r.src === child && r.dst === table))
      && (!hint || r.conname === hint));
    if (fks.length !== 1) throw new HttpError(fks.length ? 300 : 400, `${fks.length} relationships between ${table} and ${child}`);
    const fk = fks[0], c = `${alias}_${n++}`;
    const toOne = fk.src === table;
    const sub = await selectSql(tx, child, inner, c);
    const on = toOne ? `${c}.${ident(fk.dst_col)} = ${alias}.${ident(fk.src_col)}` : `${c}.${ident(fk.src_col)} = ${alias}.${ident(fk.dst_col)}`;
    const agg = toOne ? "to_jsonb(x)" : "coalesce(jsonb_agg(to_jsonb(x)), '[]')";
    parts.push(`(select ${agg} from (${sub} where ${on}) x) as ${ident(as ?? child)}`);
  }
  return `select ${parts.join(", ")} from ${ident(table)} ${alias}`;
}

const OPS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
function where(params, alias, args) {
  const conds = [];
  for (const [k, v] of params) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k)) continue;
    const dot = v.indexOf("."), op = v.slice(0, dot), val = v.slice(dot + 1), col = `${alias}.${ident(k)}`;
    if (op === "is") conds.push(`${col} is ${val === "null" ? "null" : val === "true" ? "true" : "false"}`);
    else if (op === "in") {
      args.push(val.slice(1, -1).split(",").map((x) => x.replace(/^"|"$/g, "")));
      conds.push(`${col}::text = any($${args.length}::text[])`);
    } else if (op === "ilike") { args.push(val); conds.push(`${col} ilike $${args.length}`); }
    else if (OPS[op]) { args.push(val); conds.push(`${col} ${OPS[op]} $${args.length}`); }
    else throw new HttpError(400, `operator ${op} not supported by the local backend`);
  }
  return conds.length ? ` where ${conds.join(" and ")}` : "";
}

async function rest(db, claims, req, url, body) {
  const [, , , name, fn] = url.pathname.split("/");
  const user = { role: claims.role, sub: claims.sub ?? "" };
  return asUser(db, user, async (tx) => {
    if (name === "rpc") {
      const { rows: [proc] } = await tx.query(
        `select proargnames as names, proretset as is_set, prorettype::regtype::text as ret,
                array(select format_type(t, null) from unnest(proargtypes) t) as types
           from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [fn]);
      if (!proc) throw new HttpError(404, `function ${fn} not found`);
      const keys = Object.keys(body ?? {});
      const args = keys.map((k) => {
        const v = body[k], type = proc.types[(proc.names ?? []).indexOf(k)];
        if (!type) throw new HttpError(404, `function ${fn} has no argument ${k}`);
        return { k, type, v: v === null ? null : /^jsonb?$/.test(type) ? JSON.stringify(v) : String(v) };
      });
      const call = `${ident(fn)}(${args.map((a, i) => `${ident(a.k)} => $${i + 1}::text::${a.type}`).join(", ")})`;
      const { rows } = await tx.query(proc.is_set ? `select * from ${call}` : `select ${call} as v`, args.map((a) => a.v));
      if (proc.ret === "void") return { status: 204 };
      return { status: 200, body: proc.is_set ? rows : rows[0].v };
    }
    const table = name, args = [], prefer = req.headers.prefer ?? "", params = [...url.searchParams];
    const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");
    const shape = (rows, status) => {
      if (!single) return { status, body: rows };
      if (rows.length !== 1) throw new HttpError(406, `expected 1 row, got ${rows.length}`, "PGRST116");
      return { status, body: rows[0] };
    };
    if (req.method === "GET") {
      let sql = await selectSql(tx, table, url.searchParams.get("select") ?? "*");
      sql += where(params, "t0", args);
      const order = url.searchParams.get("order");
      if (order) sql += " order by " + order.split(",").map((o) => {
        const [c, ...mods] = o.split(".");
        return `t0.${ident(c)} ${mods.includes("desc") ? "desc" : "asc"}`;
      }).join(", ");
      for (const k of ["limit", "offset"]) if (url.searchParams.get(k)) sql += ` ${k} ${Number(url.searchParams.get(k))}`;
      return shape((await tx.query(sql, args)).rows, 200);
    }
    const ret = prefer.includes("return=representation") ? " returning *" : "";
    if (req.method === "POST") {
      const list = Array.isArray(body) ? body : [body];
      const cols = Object.keys(list[0]).map(ident).join(", ");
      let sql = `insert into ${ident(table)} (${cols}) select ${cols} from jsonb_populate_recordset(null::${ident(table)}, $1::text::jsonb)`;
      const merge = prefer.includes("resolution=merge-duplicates");
      if (merge || prefer.includes("resolution=ignore-duplicates")) {
        let target = url.searchParams.get("on_conflict")?.split(",");
        target ??= (await tx.query(
          `select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
            where i.indrelid = $1::regclass and i.indisprimary`, [table])).rows.map((r) => r.attname);
        sql += ` on conflict (${target.map(ident).join(", ")}) do ` + (merge
          ? "update set " + Object.keys(list[0]).map((c) => `${ident(c)} = excluded.${ident(c)}`).join(", ") : "nothing");
      }
      const r = await tx.query(sql + ret, [JSON.stringify(list)]);
      return ret ? shape(r.rows, 201) : { status: 201 };
    }
    if (req.method === "PATCH") {
      args.push(JSON.stringify(body));
      const set = Object.keys(body).map((c) => `${ident(c)} = (jsonb_populate_record(null::${ident(table)}, $1::text::jsonb)).${ident(c)}`).join(", ");
      const r = await tx.query(`update ${ident(table)} t0 set ${set}${where(params, "t0", args)}${ret}`, args);
      return ret ? shape(r.rows, 200) : { status: 204 };
    }
    if (req.method === "DELETE") {
      const r = await tx.query(`delete from ${ident(table)} t0${where(params, "t0", args)}${ret}`, args);
      return ret ? shape(r.rows, 200) : { status: 204 };
    }
    throw new HttpError(405, "method not allowed");
  });
}

// ---- Auth subset
function auth(db, jwt) {
  const refresh = new Map(), codes = new Map();
  const publicUser = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email,
    user_metadata: u.raw_user_meta_data ?? {}, app_metadata: {}, created_at: u.created_at });
  const session = (u) => {
    const now = Math.floor(Date.now() / 1000), rt = randomBytes(24).toString("base64url");
    refresh.set(rt, u.id);
    return { access_token: jwt.sign({ sub: u.id, role: "authenticated", aud: "authenticated", email: u.email, exp: now + 3600, iat: now }),
      token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: rt, user: publicUser(u) };
  };
  const hash = (pw, salt = randomBytes(16).toString("hex")) => `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
  const one = async (sql, args) => (await db.query(sql, args)).rows[0];

  return async (req, url, body, claims) => {
    const op = url.pathname.replace("/auth/v1/", "");
    if (op === "signup") {
      if (await one("select 1 from auth.users where email = $1", [body.email])) throw new HttpError(422, "User already registered");
      const u = await one("insert into auth.users (id, aud, role, email, encrypted_password, raw_user_meta_data) values ($1,'authenticated','authenticated',$2,$3,$4) returning *",
        [randomUUID(), body.email, hash(body.password), JSON.stringify(body.data ?? {})]);
      return { status: 200, body: session(u) };
    }
    if (op === "token" && url.searchParams.get("grant_type") === "password") {
      const u = await one("select * from auth.users where email = $1", [body.email]);
      const [salt, h] = (u?.encrypted_password ?? "").split(":");
      if (!h || !timingSafeEqual(Buffer.from(h, "hex"), scryptSync(body.password, salt, 32))) throw new HttpError(400, "Invalid login credentials");
      return { status: 200, body: session(u) };
    }
    if (op === "recover") {
      const u = await one("select id from auth.users where email = $1", [body.email]);
      if (u) {
        const code = randomBytes(24).toString("base64url"), link = new URL(url.searchParams.get("redirect_to"));
        codes.set(code, { id: u.id, challenge: body.code_challenge });
        link.searchParams.set("code", code);
        console.log(`Password reset link (a real project emails this): ${link}`);
      }
      return { status: 200, body: {} };
    }
    if (op === "token" && url.searchParams.get("grant_type") === "pkce") {
      const c = codes.get(body.auth_code);
      codes.delete(body.auth_code);
      if (!c || createHash("sha256").update(body.code_verifier ?? "").digest("base64url") !== c.challenge) throw new HttpError(400, "Invalid code");
      return { status: 200, body: session(await one("select * from auth.users where id = $1", [c.id])) };
    }
    if (op === "token") {
      const id = refresh.get(body.refresh_token);
      if (!id) throw new HttpError(400, "Invalid Refresh Token");
      return { status: 200, body: session(await one("select * from auth.users where id = $1", [id])) };
    }
    if (op === "user") {
      const u = claims.sub && await one("select * from auth.users where id = $1", [claims.sub]);
      if (!u) throw new HttpError(401, "not signed in");
      if (req.method === "PUT" && body.password) await db.query("update auth.users set encrypted_password = $1 where id = $2", [hash(body.password), u.id]);
      // Supabase adds to what is there, rather than replacing it.
      if (req.method === "PUT" && body.data) {
        const { rows: [changed] } = await db.query("update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}') || $1::text::jsonb where id = $2 returning *", [JSON.stringify(body.data), u.id]);
        return { status: 200, body: publicUser(changed) };
      }
      return { status: 200, body: publicUser(u) };
    }
    if (op === "logout") return { status: 204 };
    throw new HttpError(404, `auth endpoint ${op} not supported by the local backend`);
  };
}

const PG_STATUS = { 42501: 403, 23505: 409, 23514: 400, P0001: 400 };

export async function startBackend({ port = 0, dataDir, seed = false, secret = randomBytes(32).toString("hex") } = {}) {
  const db = await createDb({ dataDir, seed });
  const jwt = makeJwt(secret), handleAuth = auth(db, jwt);
  const server = createServer(async (req, res) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    const send = (status, body) => {
      res.writeHead(status, { ...cors, "content-type": "application/json" });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return send(200, {});
    try {
      const chunks = []; for await (const c of req) chunks.push(c);
      const text = Buffer.concat(chunks).toString(), body = text ? JSON.parse(text) : undefined;
      const url = new URL(req.url, "http://localhost");
      if (!jwt.verify(req.headers.apikey ?? "")) throw new HttpError(401, "Invalid API key");
      const claims = jwt.verify((req.headers.authorization ?? "").replace(/^Bearer /, "") || req.headers.apikey);
      if (!claims) throw new HttpError(401, "JWT expired or invalid", "PGRST301");
      const r = url.pathname.startsWith("/auth/v1/") ? await handleAuth(req, url, body, claims)
        : url.pathname.startsWith("/rest/v1/") ? await rest(db, claims, req, url, body)
        : (() => { throw new HttpError(404, "not found"); })();
      send(r.status, r.body);
    } catch (e) {
      const status = e.status ?? PG_STATUS[e.code] ?? 400;
      send(status, { message: e.message, msg: e.message, code: e.code ?? null, details: null, hint: null });
    }
  });
  // Loopback only: this backend must never be reachable from the network.
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return {
    db, url: `http://127.0.0.1:${server.address().port}`,
    anonKey: jwt.sign({ role: "anon" }), serviceKey: jwt.sign({ role: "service_role" }),
    close: async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); await db.close(); },
  };
}
