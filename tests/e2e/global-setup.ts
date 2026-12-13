import { execSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import IORedis from "ioredis";
import { PrismaClient } from "@prisma/client";

const root = path.resolve(__dirname, "../..");
let server: ChildProcess | undefined;
let baseUrl = "";
let runDb = "";

/**
 * Each run gets its own brand-new database (<test db>_e2e_<timestamp>), created here and dropped in
 * teardown, so the suite never wipes an existing database. Needs a Postgres role with CREATEDB.
 */
async function createRunDatabase() {
  baseUrl = process.env.DATABASE_URL ?? "";
  const u = new URL(baseUrl);
  const base = u.pathname.slice(1);
  if (!/test/.test(base)) throw new Error(`DATABASE_URL must name a test database (got "${base}"). Run via "npm run test:e2e" (loads .env.test).`);
  runDb = `${base}_e2e_${Date.now()}`;
  const admin = new PrismaClient({ datasourceUrl: baseUrl });
  await admin.$executeRawUnsafe(`CREATE DATABASE "${runDb}"`);
  await admin.$disconnect();
  u.pathname = "/" + runDb;
  process.env.DATABASE_URL = u.toString(); // inherited by the server and by test workers
}

async function dropRunDatabase() {
  if (!runDb || process.env.E2E_KEEP_DB === "1") return;
  const admin = new PrismaClient({ datasourceUrl: baseUrl });
  await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${runDb}" WITH (FORCE)`);
  await admin.$disconnect();
}

async function waitFor(url: string, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server did not become ready at ${url}`);
}

export async function setup() {
  if (!existsSync(path.join(root, ".next/BUILD_ID"))) throw new Error("No production build found. Run `npm run build` before `npm run test:e2e`.");
  const run = (cmd: string) => execSync(cmd, { cwd: root, stdio: "inherit", env: process.env });
  await createRunDatabase();
  run("npx prisma migrate deploy");
  run("npx tsx prisma/seed.ts");
  const r = new IORedis(process.env.REDIS_URL!, { maxRetriesPerRequest: 1 });
  await r.flushdb(); // rate-limit counters from earlier runs (Redis DB reserved for tests)
  r.disconnect();
  rmSync(path.join(root, process.env.STORAGE_DIR ?? "./storage-test"), { recursive: true, force: true });

  const port = new URL(process.env.APP_URL!).port || "3100";
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], {
    cwd: root,
    env: { ...process.env, NODE_ENV: "production" },
    stdio: ["ignore", "inherit", "inherit"],
  });
  await waitFor(`${process.env.APP_URL}/api/public/admission-options`, 60_000);
}

export async function teardown() {
  if (server) {
    const exited = new Promise((r) => server!.once("exit", r));
    server.kill("SIGTERM");
    await Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);
  }
  await dropRunDatabase();
}
