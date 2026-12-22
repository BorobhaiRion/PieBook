// Runs the local backend plus the web app wired to it. Usage: npm run dev [-- --seed]
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startBackend } from "./server.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, ".data");
mkdirSync(dataDir, { recursive: true });
// Fixed secret: loopback-only development data, and logins survive restarts.
const be = await startBackend({ port: 54321, dataDir: path.join(dataDir, "pg"), secret: "piebook-local-dev", seed: process.argv.includes("--seed") });
const env = {
  NEXT_PUBLIC_SUPABASE_URL: be.url, NEXT_PUBLIC_SUPABASE_ANON_KEY: be.anonKey,
  SUPABASE_URL: be.url, SUPABASE_SERVICE_ROLE_KEY: be.serviceKey,
};
writeFileSync(path.join(dataDir, "env"), Object.entries(env).map(([k, v]) => `${k}=${v}\n`).join(""));
console.log(`Local backend: ${be.url} (settings in tools/local-backend/.data/env)`);

// The first account created becomes admin, so there is someone to approve reporters.
setInterval(() => be.db.query(
  `update profiles set role = 'admin', reporter_verified = true
    where not exists (select 1 from profiles where role = 'admin')
      and id = (select id from profiles where role <> 'ai_reporter' order by created_at limit 1)`).catch(() => {}), 1000).unref();

const web = spawn(process.execPath, [path.join(here, "../../web/node_modules/next/dist/bin/next"), "dev", "-p", process.env.PORT ?? "3000", "-H", process.env.HOST ?? "localhost"],
  { cwd: path.join(here, "../../web"), stdio: "inherit", env: { ...process.env, ...env } });
web.on("exit", async (code) => { await be.close(); process.exit(code ?? 0); });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => web.kill());
