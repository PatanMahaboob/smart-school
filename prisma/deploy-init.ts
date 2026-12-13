/*
 * Runs on every hosted build (npm run vercel-build), after `prisma migrate deploy`. Safe to repeat:
 *  - If the database already has a school, it changes nothing.
 *  - Otherwise, with DEMO_SEED=1, it loads the demo school (requires DEMO_PASSWORD, so a public
 *    deployment never uses the documented development password).
 *  - Otherwise, with BOOTSTRAP_ADMIN_EMAIL, it creates permissions, roles, templates and the first
 *    Super Admin (one-time password printed in the build log).
 *  - Otherwise it only prints what to do next.
 *
 * DEMO_RESEED=<any word>, together with DEMO_SEED=1, reloads the demo school once even though data
 * exists (DESTRUCTIVE: all data is replaced). The word is remembered in the database, so later
 * builds do not reload again; set a different word to reload once more.
 */
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { put } from "@vercel/blob";

function requirePassword() {
  if (!process.env.DEMO_PASSWORD || process.env.DEMO_PASSWORD.length < 10) {
    throw new Error("deploy-init: DEMO_SEED=1 needs DEMO_PASSWORD (10+ characters) so the demo accounts are not left on the documented password.");
  }
}

/** The demo load writes ~650 files; prove Blob accepts a write before any data is wiped. */
async function checkBlobWritable() {
  const usesBlob = process.env.STORAGE_DRIVER
    ? process.env.STORAGE_DRIVER === "blob"
    : Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
  if (!usesBlob) return;
  try {
    await put("_deploy-check.txt", new Date().toISOString(), { access: "private", contentType: "text/plain", addRandomSuffix: false, allowOverwrite: true });
    console.log("deploy-init: Blob storage accepted a test write.");
  } catch (e) {
    throw new Error(`deploy-init: Blob storage refused a test write, so the demo school was not loaded and no data was changed (${(e as Error).message}).`);
  }
}

async function main() {
  const db = new PrismaClient();
  const schools = await db.school.count();
  const users = await db.user.count();
  await db.$disconnect();
  const run = (script: string, extra: Record<string, string> = {}) =>
    execFileSync("npx", ["tsx", script], { stdio: "inherit", env: { ...process.env, ...extra } });

  const reseed = process.env.DEMO_RESEED?.trim();
  if (reseed && process.env.DEMO_SEED === "1" && (schools > 0 || users > 0)) {
    const m = new PrismaClient();
    await m.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "_deploy_state" ("key" text PRIMARY KEY, "value" text NOT NULL)`);
    const rows = await m.$queryRawUnsafe<{ value: string }[]>(`SELECT "value" FROM "_deploy_state" WHERE "key" = 'demo_reseed'`);
    await m.$disconnect();
    if (rows[0]?.value !== reseed) {
      requirePassword();
      await checkBlobWritable();
      console.log(`deploy-init: DEMO_RESEED="${reseed}" is new, reloading the demo school (existing data is replaced)…`);
      run("prisma/seed.ts", { ALLOW_DEMO_SEED: "1" });
      const w = new PrismaClient();
      await w.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "_deploy_state" ("key" text PRIMARY KEY, "value" text NOT NULL)`);
      await w.$executeRawUnsafe(`INSERT INTO "_deploy_state" ("key", "value") VALUES ('demo_reseed', $1) ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value"`, reseed);
      await w.$disconnect();
      return;
    }
    console.log(`deploy-init: DEMO_RESEED="${reseed}" was already applied; not reloading. Remove DEMO_RESEED or set a new word to reload again.`);
  }
  if (schools > 0 || users > 0) {
    console.log(`deploy-init: database already initialised (${schools} school(s), ${users} user(s)); nothing to do.`);
    return;
  }
  if (process.env.DEMO_SEED === "1") {
    requirePassword();
    await checkBlobWritable();
    console.log("deploy-init: empty database, loading demo data…");
    run("prisma/seed.ts", { ALLOW_DEMO_SEED: "1" });
    return;
  }
  if (process.env.BOOTSTRAP_ADMIN_EMAIL) {
    console.log("deploy-init: empty database, creating the first Super Admin…");
    run("prisma/bootstrap.ts");
    return;
  }
  console.log("deploy-init: empty database. Set DEMO_SEED=1 + DEMO_PASSWORD (demo school) or BOOTSTRAP_ADMIN_EMAIL (clean install) and redeploy.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
