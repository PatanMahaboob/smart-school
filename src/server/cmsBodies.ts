import { z } from "zod";
import { zDate } from "./http";

export const eventBody = z.object({
  title: z.string().trim().min(3).max(120), description: z.string().trim().min(3).max(3000), startsAt: zDate, endsAt: zDate.nullable().optional(),
  location: z.string().max(120).optional(), imageFileId: z.string().nullable().optional(), isPublic: z.boolean().default(true),
});
export const testimonialBody = z.object({
  author: z.string().trim().min(2).max(80), role: z.string().trim().min(2).max(80), quote: z.string().trim().min(10).max(600), isPublished: z.boolean().default(true),
});
