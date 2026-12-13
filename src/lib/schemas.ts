import { z } from "zod";

// Shared Zod schemas: used by React Hook Form on the client and re-validated on the server.

export const mobile = z
  .string()
  .trim()
  .regex(/^(\+?91[\s-]?)?[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");
const optMobile = z.union([mobile, z.literal("")]).optional().transform((v) => v || undefined);
const optEmail = z.union([z.string().trim().email("Enter a valid email"), z.literal("")]).optional().transform((v) => v || undefined);
const optText = (max = 120) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const name = z.string().trim().min(2, "Required").max(80).regex(/^[\p{L} .'-]+$/u, "Letters only");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

export const admissionSchema = z
  .object({
    academicYearId: z.string().min(1, "Select academic year"),
    applyingClassId: z.string().min(1, "Select a class"),
    studentFirstName: name,
    studentLastName: name,
    dob: isoDate.refine((d) => {
      const age = (Date.now() - new Date(d).getTime()) / (365.25 * 864e5);
      return age >= 2 && age <= 20;
    }, "Student age must be between 2 and 20 years"),
    gender: z.enum(GENDERS),
    nationality: z.string().trim().min(2).max(40).default("Indian"),
    bloodGroup: z.union([z.enum(BLOOD_GROUPS), z.literal("")]).optional().transform((v) => v || undefined),
    previousSchool: optText(120),
    previousClass: optText(40),
    fatherName: optText(80),
    fatherOccupation: optText(80),
    motherName: optText(80),
    motherOccupation: optText(80),
    guardianName: optText(80),
    primaryContactName: name,
    mobile,
    whatsappNumber: optMobile,
    email: optEmail,
    whatsappOptIn: z.coerce.boolean().default(false),
    addressLine: z.string().trim().min(5, "Enter full address").max(250),
    city: z.string().trim().min(2).max(60),
    state: z.string().trim().min(2).max(60),
    pincode: z.string().trim().regex(/^\d{6}$/, "6-digit PIN code"),
    consent: z.literal(true, { errorMap: () => ({ message: "Consent is required to process the application" }) }),
  })
  .refine((v) => v.fatherName || v.motherName || v.guardianName, {
    message: "Provide at least one parent or guardian name",
    path: ["fatherName"],
  });
export type AdmissionInput = z.infer<typeof admissionSchema>;

export const ADMISSION_DOC_TYPES = {
  PHOTO: { label: "Student photograph", required: true },
  BIRTH_CERTIFICATE: { label: "Birth certificate", required: true },
  TRANSFER_CERTIFICATE: { label: "Transfer certificate", required: false },
  ACADEMIC_RECORD: { label: "Previous academic records", required: false },
  ADDRESS_PROOF: { label: "Address proof", required: true },
  OTHER: { label: "Other document", required: false },
} as const;

export const enquirySchema = z.object({
  type: z.enum(["ADMISSION", "GENERAL"]).default("GENERAL"),
  name,
  phone: mobile,
  email: optEmail,
  classInterested: optText(40),
  message: z.string().trim().min(5, "Please write a short message").max(1000),
  website: z.string().max(0).optional(), // honeypot
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, "Enter username or email").max(120),
  password: z.string().min(1, "Enter password").max(200),
});

export const studentSchema = z.object({
  firstName: name,
  lastName: name,
  dob: isoDate,
  gender: z.enum(GENDERS),
  bloodGroup: z.union([z.enum(BLOOD_GROUPS), z.literal("")]).optional().transform((v) => v || undefined),
  nationality: z.string().trim().min(2).max(40).default("Indian"),
  address: optText(250),
  sectionId: z.string().min(1, "Select section"),
  rollNo: z.coerce.number().int().min(1).max(999).optional(),
  parent: z.object({
    name,
    relation: z.enum(["FATHER", "MOTHER", "GUARDIAN"]),
    phone: mobile,
    whatsappNumber: optMobile,
    email: optEmail,
    occupation: optText(80),
    whatsappOptIn: z.coerce.boolean().default(false),
  }),
});

export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "LEAVE"] as const;
