import { z } from "zod";
import { route } from "@/server/http";
import { trackAdmission } from "@/server/services/admissions";
import { resolvePublicSchool } from "@/server/school";
import { mobile } from "@/lib/schemas";

export const POST = route(
  { auth: "public", body: z.object({ applicationNo: z.string().trim().min(5).max(30), mobile }), rateLimit: { name: "track", limit: 20, windowSec: 600 } },
  async ({ req, body }) => {
    const school = await resolvePublicSchool(req.headers.get("host"));
    return trackAdmission(school.id, body.applicationNo, body.mobile);
  },
);
