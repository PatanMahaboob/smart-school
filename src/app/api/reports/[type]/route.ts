import { z } from "zod";
import { route } from "@/server/http";
import { runReport } from "@/server/services/reports";
import { reportXlsx, fileResponse, XLSX } from "@/server/export";
import { reportPdf } from "@/server/pdf/documents";
import { audit } from "@/server/audit";

export const GET = route({ auth: "user", query: z.record(z.string()) }, async ({ ctx, params, query }) => {
  const { format = "json", ...filters } = query;
  const r = await runReport(ctx, params.type, filters);
  if (format === "json") return r;
  await audit(ctx, "report.export", "Report", params.type, { after: { format, filters } });
  const name = `${params.type}-${new Date().toISOString().slice(0, 10)}`;
  if (format === "xlsx") return fileResponse(await reportXlsx(r), `${name}.xlsx`, XLSX);
  return fileResponse(await reportPdf(ctx.schoolId, r), `${name}.pdf`, "application/pdf", true);
});
