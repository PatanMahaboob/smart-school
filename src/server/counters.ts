import type { Tx } from "./db";

/** Atomically increments and returns a per-school counter (safe under concurrency). */
export async function nextCounter(tx: Tx, schoolId: string, key: string): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "Counter" ("schoolId", "key", "value") VALUES (${schoolId}, ${key}, 1)
    ON CONFLICT ("schoolId", "key") DO UPDATE SET "value" = "Counter"."value" + 1
    RETURNING "value"`;
  return Number(rows[0].value);
}

export const pad = (n: number, w = 6) => String(n).padStart(w, "0");
