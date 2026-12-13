import { z } from "zod";
import { route, zPage, paging } from "@/server/http";
import { listInvoices } from "@/server/services/fees";

export const GET = route(
  {
    auth: "fees.read",
    query: zPage.extend({ status: z.enum(["UNPAID", "PARTIAL", "PAID", "CANCELLED"]).optional(), classId: z.string().optional(), sectionId: z.string().optional(), studentId: z.string().optional(), overdue: z.string().optional(), academicYearId: z.string().optional() }),
  },
  async ({ ctx, query }) => listInvoices(ctx, { ...query, overdue: query.overdue === "1", ...paging(query) }),
);
