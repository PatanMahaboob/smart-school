import { z } from "zod";
import { AdmissionStatus } from "@prisma/client";
import { route, zPage, paging } from "@/server/http";
import { listAdmissions } from "@/server/services/admissions";

const q = zPage.extend({ status: z.nativeEnum(AdmissionStatus).optional(), classId: z.string().optional(), academicYearId: z.string().optional() });

export const GET = route({ auth: "admissions.read", query: q }, async ({ ctx, query }) =>
  listAdmissions(ctx, { ...query, ...paging(query) }),
);
