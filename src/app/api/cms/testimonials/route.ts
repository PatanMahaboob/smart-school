import { route } from "@/server/http";
import { saveTestimonial } from "@/server/services/cms";
import { testimonialBody } from "@/server/cmsBodies";

export const POST = route({ auth: "cms.manage", body: testimonialBody }, async ({ ctx, body }) => saveTestimonial(ctx, body));
