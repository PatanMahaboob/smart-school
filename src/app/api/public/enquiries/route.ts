import { route } from "@/server/http";
import { db } from "@/server/db";
import { enquirySchema } from "@/lib/schemas";
import { resolvePublicSchool } from "@/server/school";
import { digits } from "@/server/services/admissions";

export const POST = route({ auth: "public", body: enquirySchema, rateLimit: { name: "enquiry", limit: 5, windowSec: 3600 } }, async ({ req, body }) => {
  if (body.website) return { ok: true }; // honeypot filled → silently drop bots
  const school = await resolvePublicSchool(req.headers.get("host"));
  const { website: _w, ...data } = body;
  void _w;
  await db.enquiry.create({ data: { ...data, phone: digits(data.phone), schoolId: school.id } });
  return { ok: true };
});
