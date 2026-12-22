// Boots Postgres (PGlite) with the parts of Supabase our migrations rely on,
// then runs every file in supabase/migrations in order.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const here = path.dirname(fileURLToPath(import.meta.url));
export const supabaseDir = path.join(here, "..", "..", "supabase");

// Mirrors Supabase's roles, auth schema and default grants.
const SUPABASE_BASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create schema extensions;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    instance_id uuid, aud text, role text,
    email text unique, encrypted_password text,
    raw_user_meta_data jsonb,
    confirmation_token text, recovery_token text,
    email_change_token_new text, email_change text,
    created_at timestamptz default now(), updated_at timestamptz default now()
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$
    select nullif(current_setting('request.jwt.claim.role', true), '') $$;
  grant usage on schema public, auth, extensions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export async function createDb({ dataDir, seed = false } = {}) {
  const db = new PGlite({ dataDir, extensions: { pg_trgm } });
  const { rows } = await db.query("select 1 from pg_roles where rolname = 'anon'");
  const isNew = rows.length === 0;
  if (isNew) await db.exec(SUPABASE_BASE);

  // Remember which files ran, so an existing database only gets the new ones.
  const dir = path.join(supabaseDir, "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const { rows: [{ tracked }] } = await db.query("select to_regclass('local_meta.migrations') is not null as tracked");
  if (!tracked) {
    await db.exec("create schema local_meta; create table local_meta.migrations (file text primary key)");
    // Databases from before this table existed stopped at 0004.
    if (!isNew) await db.exec(`insert into local_meta.migrations values ${files.filter((f) => f < "0005").map((f) => `('${f}')`).join(", ")}`);
  }
  const done = new Set((await db.query("select file from local_meta.migrations")).rows.map((r) => r.file));
  for (const file of files.filter((f) => !done.has(f))) {
    try {
      await db.exec(readFileSync(path.join(dir, file), "utf8"));
      await db.query("insert into local_meta.migrations values ($1)", [file]);
    } catch (e) {
      throw new Error(`Migration ${file} failed: ${e.message}`, { cause: e });
    }
  }
  if (isNew && seed) await db.exec(readFileSync(path.join(supabaseDir, "seed.sql"), "utf8"));
  return db;
}

/** Runs fn in a transaction as the given role/user, so RLS applies as in Supabase. */
export function asUser(db, { role = "anon", sub = "" } = {}, fn) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)", [sub, role]);
    if (!["anon", "authenticated", "service_role"].includes(role)) throw new Error("bad role");
    await tx.exec(`set local role ${role}`);
    return fn(tx);
  });
}
