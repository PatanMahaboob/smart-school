import { route } from "@/server/http";
import { saveTestimonial, deleteTestimonial } from "@/server/services/cms";
import { testimonialBody } from "@/server/cmsBodies";

export const PUT = route({ auth: "cms.manage", body: testimonialBody }, async ({ ctx, params, body }) => saveTestimonial(ctx, body, params.id));
export const DELETE = route({ auth: "cms.manage" }, async ({ ctx, params }) => deleteTestimonial(ctx, params.id));
