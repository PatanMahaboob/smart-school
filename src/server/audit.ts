import { db, type Tx } from "./db";
import type { Ctx } from "./http";

export async function audit(
  ctx: Pick<Ctx, "schoolId" | "user" | "ip"> | null,
  action: string,
  entity: string,
  entityId: string | null,
  data?: { before?: unknown; after?: unknown },
  tx: Tx = db,
) {
  await tx.auditLog.create({
    data: {
      schoolId: ctx?.schoolId ?? null,
      userId: ctx?.user.id ?? null,
      ip: ctx?.ip ?? null,
      action,
      entity,
      entityId,
      before: data?.before === undefined ? undefined : JSON.parse(JSON.stringify(data.before)),
      after: data?.after === undefined ? undefined : JSON.parse(JSON.stringify(data.after)),
    },
  });
}
