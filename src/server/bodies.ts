import { z } from "zod";
import { StaffType } from "@prisma/client";
import { zDate } from "./http";
import { mobile } from "@/lib/schemas";

export const staffBody = z.object({
  name: z.string().trim().min(2).max(80), type: z.nativeEnum(StaffType), designation: z.string().trim().min(2).max(60),
  department: z.string().max(60).optional(), qualifications: z.string().max(200).optional(), phone: mobile, email: z.string().email().optional(),
  address: z.string().max(250).optional(), joinedOn: zDate, roles: z.array(z.enum(["SCHOOL_ADMIN", "RECEPTIONIST", "TEACHER", "ACCOUNTANT"])).default([]),
  specialization: z.string().max(80).optional(), bio: z.string().max(600).optional(), showOnWebsite: z.boolean().optional(),
});

export const structureBody = z.object({
  academicYearId: z.string(), classId: z.string(), name: z.string().trim().min(2).max(60), dueDate: zDate,
  lateFeeAmount: z.number().min(0).max(100000).default(0), allowPartial: z.boolean().default(true),
  items: z.array(z.object({ categoryId: z.string(), amount: z.number().positive().max(10_000_000) })).min(1),
});

export const announcementBody = z.object({
  type: z.enum(["GENERAL", "HOLIDAY", "EXAMINATION", "PARENT_MEETING", "EVENT", "FEE_REMINDER", "EMERGENCY", "TRANSPORT"]),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(5000),
  audience: z.enum(["ALL", "TARGETED", "STAFF"]),
  classIds: z.array(z.string()).default([]),
  sectionIds: z.array(z.string()).default([]),
  publishAt: zDate.nullable().optional(),
  eventDate: zDate.nullable().optional(),
  eventEndDate: zDate.nullable().optional(),
  showOnWebsite: z.boolean().default(true),
  notifyParents: z.boolean().default(true),
  attachmentIds: z.array(z.string()).max(5).default([]),
  action: z.enum(["draft", "publish", "schedule"]),
});
