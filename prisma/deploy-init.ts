/*
 * Runs on every hosted build (npm run vercel-build), after `prisma migrate deploy`. Safe to repeat:
 *  - If the database already has a school, it changes nothing.
 *  - Otherwise, with DEMO_SEED=1, it loads the demo school (requires DEMO_PASSWORD, so a public
 *    deployment never uses the documented development password).
 *  - Otherwise, with BOOTSTRAP_ADMIN_EMAIL, it creates permissions, roles, templates and the first
 *    Super Admin (one-time password printed in the build log).
 *  - Otherwise it only prints what to do next.
 */
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

async function main() {
  const db = new PrismaClient();
  const schools = await db.school.count();
  const users = await db.user.count();
  await db.$disconnect();
  const run = (script: string, extra: Record<string, string> = {}) =>
    execFileSync("npx", ["tsx", script], { stdio: "inherit", env: { ...process.env, ...extra } });

  if (schools > 0 || users > 0) {
    console.log(`deploy-init: database already initialised (${schools} school(s), ${users} user(s)); nothing to do.`);
    return;
  }
  if (process.env.DEMO_SEED === "1") {
    if (!process.env.DEMO_PASSWORD || process.env.DEMO_PASSWORD.length < 10) {
      throw new Error("deploy-init: DEMO_SEED=1 needs DEMO_PASSWORD (10+ characters) so the demo accounts are not left on the documented password.");
    }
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
