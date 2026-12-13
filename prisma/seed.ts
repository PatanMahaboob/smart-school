/* Demo data for development. Run: npm run db:seed  (DESTRUCTIVE: wipes all tables first). */
import { PrismaClient, AttendanceStatus, Gender, Prisma } from "@prisma/client";
import sharp from "sharp";
import { DateTime } from "luxon";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLE_LABELS, ROLE_KEYS } from "../src/lib/permissions";
import { DEFAULT_TEMPLATES } from "../src/server/notifications/templates";
import { hashPassword } from "../src/server/auth/password";
import { saveUpload } from "../src/server/storage";
import { DEFAULT_SCALE, approveExam, publishExam, saveMarks } from "../src/server/services/exams";
import { generateInvoices, capturePayment } from "../src/server/services/fees";
import { saveAnnouncement } from "../src/server/services/announcements";
import { createHomework } from "../src/server/services/homework";
import type { Ctx } from "../src/server/http";
import type { PermissionKey, RoleKey } from "../src/lib/permissions";

process.env.DISABLE_QUEUE = "1";
const db = new PrismaClient();

// Deterministic PRNG so the demo data is the same on every seed.
let seed = 20261207;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

// Override with DEMO_PASSWORD for any deployment reachable by others.
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "Demo@2026school";

const BOYS = ["Aarav", "Vihaan", "Arjun", "Reyansh", "Sai", "Krishna", "Ishaan", "Rohan", "Aditya", "Karthik", "Rahul", "Nikhil", "Pranav", "Harsha", "Varun", "Siddharth", "Abhinav", "Charan", "Teja", "Manish"];
const GIRLS = ["Aadhya", "Ananya", "Diya", "Saanvi", "Ira", "Myra", "Kavya", "Sneha", "Pooja", "Lakshmi", "Meera", "Riya", "Shreya", "Harini", "Tanvi", "Nandini", "Keerthi", "Divya", "Sahithi", "Varsha"];
const SURNAMES = ["Reddy", "Sharma", "Rao", "Kumar", "Naidu", "Verma", "Iyer", "Patel", "Gupta", "Chowdary", "Varma", "Menon", "Joshi", "Nair", "Agarwal", "Goud", "Shetty", "Das", "Pillai", "Kapoor"];
const OCCUPATIONS = ["Software Engineer", "Doctor", "Business Owner", "Teacher", "Government Employee", "Bank Officer", "Architect", "Farmer", "Accountant", "Lawyer"];

async function svgPng(svg: string, fmt: "png" | "jpeg" = "png") {
  const s = sharp(Buffer.from(svg));
  return fmt === "png" ? s.png().toBuffer() : s.jpeg({ quality: 82 }).toBuffer();
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
function sceneSvg(rawTitle: string, hue: number, motif: string, w = 1200, h = 800) {
  const title = xml(rawTitle);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},65%,45%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},70%,30%)"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  ${Array.from({ length: 14 }, (_, i) => `<circle cx="${(i * 97) % w}" cy="${(i * 173) % h}" r="${40 + (i % 5) * 30}" fill="white" opacity="0.06"/>`).join("")}
  <text x="50%" y="48%" font-size="${w / 9}" text-anchor="middle" fill="white" opacity="0.9" font-family="sans-serif">${motif}</text>
  <text x="50%" y="72%" font-size="${w / 22}" text-anchor="middle" fill="white" font-family="sans-serif" font-weight="bold">${title}</text>
</svg>`;
}

function avatarSvg(initials: string, hue: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="360"><rect width="100%" height="100%" fill="hsl(${hue},45%,88%)"/>
  <circle cx="150" cy="140" r="70" fill="hsl(${hue},40%,65%)"/><rect x="50" y="230" width="200" height="160" rx="90" fill="hsl(${hue},40%,65%)"/>
  <text x="150" y="160" font-size="56" text-anchor="middle" fill="white" font-family="sans-serif" font-weight="bold">${initials}</text></svg>`;
}

async function wipe() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

async function main() {
  // Demo data (and the shared demo password) is for development only. The seed also empties every table.
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "1") {
    throw new Error("Refusing to run the demo seed with NODE_ENV=production: it wipes all data and creates demo accounts.");
  }
  console.log("Wiping database…");
  await wipe();

  // ── RBAC ──
  for (const [key, description] of Object.entries(PERMISSIONS)) await db.permission.create({ data: { key, description } });
  const perms = await db.permission.findMany();
  for (const key of ROLE_KEYS) {
    await db.role.create({
      data: {
        key, name: ROLE_LABELS[key],
        permissions: { create: DEFAULT_ROLE_PERMISSIONS[key].map((p: PermissionKey) => ({ permissionId: perms.find((x) => x.key === p)!.id })) },
      },
    });
  }
  const roles = Object.fromEntries((await db.role.findMany()).map((r) => [r.key, r.id])) as Record<RoleKey, string>;

  // ── System notification templates ──
  for (const t of DEFAULT_TEMPLATES) {
    for (const channel of ["WHATSAPP", "EMAIL", "IN_APP"] as const) {
      await db.notificationTemplate.create({
        data: { schoolId: null, eventType: t.eventType, channel, providerTemplate: channel === "WHATSAPP" ? t.providerTemplate : null, subject: t.title, body: t.body, variables: t.variables },
      });
    }
  }

  const pw = await hashPassword(DEMO_PASSWORD);
  const superAdmin = await db.user.create({ data: { username: "superadmin", email: "superadmin@demo.school", name: "Platform Super Admin", passwordHash: pw } });
  await db.userRole.create({ data: { userId: superAdmin.id, roleId: roles.SUPER_ADMIN, schoolId: null } });

  // ── School ──
  console.log("Creating school…");
  const school = await db.school.create({
    data: {
      name: "Green Valley Public School", slug: "greenvalley", code: "GVS", email: "info@greenvalley.demo", phone: "+91 40 2345 6789",
      address: "Plot 42, Road No. 12, Banjara Hills", city: "Hyderabad", state: "Telangana", pincode: "500034",
    },
  });
  const sid = school.id;
  const logoPng = await svgPng(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" rx="56" fill="#1e3a8a"/><path d="M128 40 L208 90 L128 140 L48 90Z" fill="#fbbf24"/><path d="M78 110 v50 c0 20 100 20 100 0 v-50 l-50 30z" fill="#fff"/><text x="128" y="222" font-size="40" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="bold">GVPS</text></svg>`);
  const logo = await saveUpload({ schoolId: sid, data: logoPng, originalName: "logo.png", isPublic: true });
  await db.school.update({ where: { id: sid }, data: { logoFileId: logo.id } });
  await db.schoolSettings.create({
    data: {
      schoolId: sid, tagline: "Nurturing curious minds since 1998", principalName: "Dr. Lakshmi Narayanan", gradingScale: DEFAULT_SCALE,
      receiptFooter: "Fees once paid are non-transferable. This is a computer-generated receipt and needs no physical signature.",
      socialLinks: { facebook: "https://facebook.com/", instagram: "https://instagram.com/", youtube: "https://youtube.com/" },
      mapEmbedUrl: "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3806.4!2d78.43!3d17.41!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMTfCsDI0JzM2LjAiTiA3OMKwMjUnNDguMCJF!5e0!3m2!1sen!2sin!4v1",
    },
  });
  const branch = await db.branch.create({ data: { schoolId: sid, name: "Banjara Hills Campus", code: "MAIN", isMain: true, address: "Road No. 12, Banjara Hills" } });

  const prevYear = await db.academicYear.create({ data: { schoolId: sid, name: "2025-26", startDate: d("2025-04-01"), endDate: d("2026-03-31") } });
  const year = await db.academicYear.create({ data: { schoolId: sid, name: "2026-27", startDate: d("2026-04-01"), endDate: d("2027-03-31"), isCurrent: true } });
  const nextYear = await db.academicYear.create({ data: { schoolId: sid, name: "2027-28", startDate: d("2027-04-01"), endDate: d("2028-03-31") } });
  void prevYear;

  const subjectDefs = [
    ["English", "ENG"], ["Hindi", "HIN"], ["Telugu", "TEL"], ["Mathematics", "MAT"], ["Science", "SCI"], ["Social Studies", "SST"], ["Computer Science", "CSC"], ["Environmental Studies", "EVS"],
  ] as const;
  const subjects: Record<string, string> = {};
  for (const [name, code] of subjectDefs) subjects[code] = (await db.subject.create({ data: { schoolId: sid, name, code } })).id;

  const classDefs = [["LKG", -1], ["UKG", 0], ...Array.from({ length: 10 }, (_, i) => [`Class ${i + 1}`, i + 1])] as [string, number][];
  const subjectsFor = (lvl: number) =>
    lvl <= 0 ? ["ENG", "MAT", "EVS"] : lvl <= 2 ? ["ENG", "HIN", "TEL", "MAT", "EVS"] : lvl <= 5 ? ["ENG", "HIN", "TEL", "MAT", "EVS", "CSC"] : ["ENG", "HIN", "TEL", "MAT", "SCI", "SST", "CSC"];

  const classes: { id: string; name: string; level: number; sections: { id: string; name: string }[] }[] = [];
  for (const y of [year, nextYear]) {
    for (const [name, level] of classDefs) {
      const c = await db.class.create({
        data: {
          schoolId: sid, academicYearId: y.id, branchId: branch.id, name, numericLevel: level,
          subjects: { create: subjectsFor(level).map((code) => ({ subjectId: subjects[code] })) },
          sections: { create: (level >= 9 ? ["A"] : ["A", "B"]).map((s) => ({ schoolId: sid, name: s, capacity: 40 })) },
        },
        include: { sections: true },
      });
      if (y.id === year.id) classes.push({ id: c.id, name, level, sections: c.sections.map((s) => ({ id: s.id, name: s.name })) });
    }
  }

  // ── Staff ──
  console.log("Creating staff…");
  let emp = 0;
  const mkStaff = async (o: { name: string; username: string; email: string; designation: string; type: "TEACHING" | "NON_TEACHING"; roles: RoleKey[]; qual: string; spec?: string; dept?: string }) => {
    emp++;
    const u = await db.user.create({ data: { schoolId: sid, username: o.username, email: o.email, name: o.name, passwordHash: pw, phone: `90000${String(emp).padStart(5, "0")}` } });
    for (const r of o.roles) await db.userRole.create({ data: { userId: u.id, roleId: roles[r], schoolId: sid } });
    const s = await db.staff.create({
      data: {
        schoolId: sid, userId: u.id, employeeId: `EMP${String(emp).padStart(4, "0")}`, name: o.name, type: o.type, designation: o.designation, department: o.dept,
        qualifications: o.qual, phone: `90000${String(emp).padStart(5, "0")}`, email: o.email, joinedOn: d(`20${10 + (emp % 14)}-06-01`),
      },
    });
    const t = o.type === "TEACHING"
      ? await db.teacher.create({ data: { schoolId: sid, staffId: s.id, specialization: o.spec, showOnWebsite: true, bio: `${o.name.split(" ")[0]} teaches ${o.spec} and mentors students for olympiads and inter-school events.` } })
      : null;
    return { user: u, staff: s, teacher: t };
  };
  await mkStaff({ name: "Dr. Lakshmi Narayanan", username: "principal", email: "principal@greenvalley.demo", designation: "Principal", type: "NON_TEACHING", roles: ["SCHOOL_ADMIN"], qual: "Ph.D. (Education), M.Sc.", dept: "Administration" });
  await mkStaff({ name: "Suresh Babu", username: "admin", email: "admin@greenvalley.demo", designation: "School Administrator", type: "NON_TEACHING", roles: ["SCHOOL_ADMIN"], qual: "MBA", dept: "Administration" });
  await mkStaff({ name: "Priya Menon", username: "reception", email: "reception@greenvalley.demo", designation: "Front Office Executive", type: "NON_TEACHING", roles: ["RECEPTIONIST"], qual: "B.Com", dept: "Front Office" });
  await mkStaff({ name: "Ramesh Gupta", username: "accounts", email: "accounts@greenvalley.demo", designation: "Senior Accountant", type: "NON_TEACHING", roles: ["ACCOUNTANT"], qual: "M.Com, CA Inter", dept: "Accounts" });

  const teacherDefs: [string, string, string][] = [
    ["Anitha Reddy", "ENG", "M.A. English, B.Ed"], ["Rajesh Kumar", "MAT", "M.Sc. Mathematics, B.Ed"], ["Sunita Sharma", "HIN", "M.A. Hindi, B.Ed"],
    ["Venkat Rao", "TEL", "M.A. Telugu, B.Ed"], ["Deepa Iyer", "SCI", "M.Sc. Physics, B.Ed"], ["Mohammed Imran", "SST", "M.A. History, B.Ed"],
    ["Kiran Varma", "CSC", "M.Tech, B.Ed"], ["Shalini Nair", "EVS", "M.Sc. Botany, B.Ed"], ["Arvind Joshi", "MAT", "M.Sc. Applied Maths, B.Ed"],
    ["Padma Chowdary", "ENG", "M.A. Literature, B.Ed"], ["Srinivas Goud", "SCI", "M.Sc. Chemistry, B.Ed"], ["Kavitha Pillai", "EVS", "B.Sc., D.El.Ed (Montessori)"],
  ];
  const teachers: { id: string; spec: string; name: string }[] = [];
  for (const [i, [name, spec, qual]] of teacherDefs.entries()) {
    const uname = i === 0 ? "teacher" : name.split(" ")[0].toLowerCase();
    const t = await mkStaff({ name, username: uname, email: `${uname}@greenvalley.demo`, designation: i < 6 ? "Senior Teacher" : "Teacher", type: "TEACHING", roles: ["TEACHER"], qual, spec: subjectDefs.find((s) => s[1] === spec)![0], dept: "Academics" });
    teachers.push({ id: t.teacher!.id, spec, name });
  }
  const bySpec = (code: string) => teachers.filter((t) => t.spec === code);

  // Assignments & class teachers. Teacher #0 (Anitha, login "teacher") is class teacher of Class 5-A and teaches English widely.
  const allSections = classes.flatMap((c) => c.sections.map((s) => ({ ...s, classId: c.id, className: c.name, level: c.level })));
  let ctIdx = 0;
  for (const s of allSections) {
    const ct = s.className === "Class 5" && s.name === "A" ? teachers[0] : teachers[(ctIdx++ + 1) % teachers.length];
    await db.section.update({ where: { id: s.id }, data: { classTeacherId: ct.id } });
    for (const code of subjectsFor(s.level)) {
      const pool = bySpec(code);
      const t = code === "ENG" && s.level >= 3 && s.level <= 7 ? teachers[0] : pool[(s.level + s.name.charCodeAt(0)) % pool.length];
      await db.teacherAssignment.create({ data: { schoolId: sid, teacherId: t.id, sectionId: s.id, subjectId: subjects[code] } });
    }
  }

  // Timetable (Mon–Sat, 6 periods) without teacher clashes; skip a slot if the teacher is busy.
  const periods = [["08:45", "09:30"], ["09:30", "10:15"], ["10:30", "11:15"], ["11:15", "12:00"], ["12:40", "13:25"], ["13:25", "14:10"]];
  const busy = new Set<string>();
  for (const s of allSections) {
    const codes = subjectsFor(s.level);
    const asg = await db.teacherAssignment.findMany({ where: { sectionId: s.id } });
    for (let day = 1; day <= 6; day++) {
      for (let p = 1; p <= 6; p++) {
        const code = codes[(day + p + s.level) % codes.length];
        const tId = asg.find((a) => a.subjectId === subjects[code])?.teacherId ?? null;
        const k = `${tId}:${day}:${p}`;
        if (tId && busy.has(k)) continue;
        if (tId) busy.add(k);
        await db.timetable.create({
          data: { schoolId: sid, academicYearId: year.id, sectionId: s.id, dayOfWeek: day, period: p, startTime: periods[p - 1][0], endTime: periods[p - 1][1], subjectId: subjects[code], teacherId: tId },
        });
      }
    }
  }

  // ── Students & parents ──
  console.log("Creating students and parents…");
  let stuSeq = 0;
  let parentSeq = 0;
  const studentIds: string[] = [];
  const photoCache: string[] = [];
  for (let i = 0; i < 6; i++) photoCache.push((await saveUpload({ schoolId: sid, data: await svgPng(avatarSvg("", i * 60)), originalName: `photo${i}.png` })).id);

  const mkParent = async (name: string, phone: string, optIn: boolean, username?: string) => {
    parentSeq++;
    const u = await db.user.create({
      data: { schoolId: sid, username: username ?? phone, name, phone, email: username ? `${username}@greenvalley.demo` : `parent${parentSeq}@mail.demo`, passwordHash: pw },
    });
    await db.userRole.create({ data: { userId: u.id, roleId: roles.PARENT, schoolId: sid } });
    return db.parent.create({
      data: { schoolId: sid, userId: u.id, name, phone, whatsappNumber: phone, email: u.email, occupation: pick(OCCUPATIONS), whatsappOptIn: optIn, optInAt: optIn ? new Date() : null, address: "Hyderabad" },
    });
  };
  const mkStudent = async (sectionId: string, rollNo: number, level: number, opts: { first?: string; last?: string; gender?: Gender; username?: string } = {}) => {
    stuSeq++;
    const gender = opts.gender ?? (rnd() < 0.5 ? "MALE" : "FEMALE");
    const first = opts.first ?? pick(gender === "MALE" ? BOYS : GIRLS);
    const last = opts.last ?? pick(SURNAMES);
    const admissionNo = `GVS${2026 - Math.max(0, Math.min(level, 6))}${String(stuSeq).padStart(4, "0")}`;
    const u = await db.user.create({ data: { schoolId: sid, username: opts.username ?? admissionNo.toLowerCase(), name: `${first} ${last}`, passwordHash: pw } });
    await db.userRole.create({ data: { userId: u.id, roleId: roles.STUDENT, schoolId: sid } });
    const birthYear = 2026 - (level + 5) - (rnd() < 0.3 ? 1 : 0);
    const s = await db.student.create({
      data: {
        schoolId: sid, userId: u.id, admissionNo, firstName: first, lastName: last, gender, dob: d(`${birthYear}-${String(1 + Math.floor(rnd() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rnd() * 27)).padStart(2, "0")}`),
        bloodGroup: pick(["A+", "B+", "O+", "AB+", "O-", "B-"]), address: `${Math.floor(rnd() * 300)}, ${pick(["Jubilee Hills", "Madhapur", "Kondapur", "Ameerpet", "Gachibowli", "Begumpet"])}, Hyderabad`,
        photoFileId: photoCache[stuSeq % photoCache.length], joinedOn: d(`${2026 - Math.min(level + 1, 8)}-06-10`),
      },
    });
    await db.studentEnrollment.create({ data: { schoolId: sid, studentId: s.id, academicYearId: year.id, sectionId, rollNo } });
    studentIds.push(s.id);
    return s;
  };

  // Demo family: one parent with two children (profile switching) — Class 5-A and Class 2-B.
  const demoParent = await mkParent("Venkata Krishna Reddy", "9876500001", true, "parent");
  const c5a = allSections.find((s) => s.className === "Class 5" && s.name === "A")!;
  const c2b = allSections.find((s) => s.className === "Class 2" && s.name === "B")!;
  const demoChild1 = await mkStudent(c5a.id, 1, 5, { first: "Aarav", last: "Reddy", gender: "MALE", username: "student" });
  const demoChild2 = await mkStudent(c2b.id, 1, 2, { first: "Saanvi", last: "Reddy", gender: "FEMALE" });
  for (const st of [demoChild1, demoChild2]) await db.studentParent.create({ data: { studentId: st.id, parentId: demoParent.id, relation: "FATHER", isPrimary: true } });
  // Second parent account for isolation testing.
  const otherParent = await mkParent("Meena Sharma", "9876500002", true, "parent2");
  const otherChild = await mkStudent(c5a.id, 2, 5, { first: "Diya", last: "Sharma", gender: "FEMALE" });
  await db.studentParent.create({ data: { studentId: otherChild.id, parentId: otherParent.id, relation: "MOTHER", isPrimary: true } });

  for (const s of allSections) {
    const existing = await db.studentEnrollment.count({ where: { sectionId: s.id } });
    const n = (s.level <= 0 ? 8 : 10) - existing;
    for (let r = 0; r < n; r++) {
      const st = await mkStudent(s.id, existing + r + 1, s.level);
      const parentName = `${pick(BOYS)} ${st.lastName}`;
      const p = await mkParent(parentName, `98${String(70000000 + parentSeq * 37).slice(0, 8)}`, rnd() < 0.8);
      await db.studentParent.create({ data: { studentId: st.id, parentId: p.id, relation: "FATHER", isPrimary: true } });
    }
  }

  // ── Attendance: school days from 2026-11-02 to today, ~93% present ──
  console.log("Creating attendance…");
  const school2 = await db.school.findUniqueOrThrow({ where: { id: sid } });
  const today = DateTime.now().setZone(school2.timezone).startOf("day");
  const enrolls = await db.studentEnrollment.findMany({ where: { academicYearId: year.id } });
  const adminUser = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
  const rows: Prisma.AttendanceCreateManyInput[] = [];
  for (let day = DateTime.fromISO("2026-09-01"); day < today; day = day.plus({ days: 1 })) {
    if (day.weekday === 7 || ["2026-10-02", "2026-10-20", "2026-10-21", "2026-11-14"].includes(day.toISODate()!)) continue;
    for (const e of enrolls) {
      const r = rnd();
      const status: AttendanceStatus = r < 0.9 ? "PRESENT" : r < 0.95 ? "ABSENT" : r < 0.98 ? "LATE" : "LEAVE";
      rows.push({ schoolId: sid, studentId: e.studentId, sectionId: e.sectionId, academicYearId: year.id, date: d(day.toISODate()!), status, markedById: adminUser.id });
    }
  }
  for (let i = 0; i < rows.length; i += 5000) await db.attendance.createMany({ data: rows.slice(i, i + 5000) });

  // Staff attendance for the last 10 days
  const allStaff = await db.staff.findMany({ where: { schoolId: sid } });
  for (let k = 1; k <= 10; k++) {
    const day = today.minus({ days: k });
    if (day.weekday === 7) continue;
    for (const s of allStaff) await db.staffAttendance.create({ data: { schoolId: sid, staffId: s.id, date: d(day.toISODate()!), status: rnd() < 0.95 ? "PRESENT" : "LEAVE" } });
  }

  const ctx = {
    sessionId: "seed", user: { id: adminUser.id, name: adminUser.name, username: "admin", email: adminUser.email }, schoolId: sid, ip: "seed",
    roles: ["SCHOOL_ADMIN"], permissions: new Set(DEFAULT_ROLE_PERMISSIONS.SCHOOL_ADMIN), mfaPending: false,
  } as Ctx;

  // ── Fees ──
  console.log("Creating fees, invoices and payments…");
  const cat = async (name: string, type: Prisma.FeeCategoryCreateInput["type"]) => (await db.feeCategory.create({ data: { schoolId: sid, name, type } })).id;
  const fc = {
    tuition: await cat("Tuition Fee", "TUITION"), term: await cat("Term Fee", "TERM"), exam: await cat("Examination Fee", "EXAMINATION"), transport: await cat("Transport Fee", "TRANSPORT"),
    library: await cat("Library Fee", "LIBRARY"), lab: await cat("Laboratory Fee", "LABORATORY"), sports: await cat("Sports Fee", "SPORTS"), misc: await cat("Miscellaneous", "MISCELLANEOUS"),
    admission: await cat("Admission Fee", "ADMISSION"), late: await cat("Late Fee", "LATE_FEE"),
  };
  // Scholarship for one student
  await db.studentDiscount.create({ data: { schoolId: sid, studentId: otherChild.id, academicYearId: year.id, categoryId: fc.tuition, kind: "SCHOLARSHIP", percent: 25, reason: "Merit scholarship (topped Class 4)", approvedById: adminUser.id } });

  const terms = [
    { name: "Term 1", due: "2026-06-15" },
    { name: "Term 2", due: "2026-10-15" },
    { name: "Term 3", due: "2026-12-14" },
  ];
  let rct = 0;
  for (const c of classes) {
    const base = 9000 + Math.max(0, c.level) * 1100;
    for (const [ti, t] of terms.entries()) {
      const items = [
        { categoryId: fc.tuition, amount: base },
        { categoryId: fc.exam, amount: 750 },
        ...(ti === 0 ? [{ categoryId: fc.library, amount: 500 }, { categoryId: fc.sports, amount: 800 }] : []),
        ...(c.level >= 6 && ti === 0 ? [{ categoryId: fc.lab, amount: 1200 }] : []),
      ];
      const fs = await db.feeStructure.create({
        data: {
          schoolId: sid, academicYearId: year.id, classId: c.id, name: `${t.name} — 2026-27`, dueDate: d(t.due), lateFeeAmount: 250, allowPartial: true,
          items: { create: items },
        },
      });
      await generateInvoices(ctx, fs.id, { notifyParents: false });
      const invs = await db.studentInvoice.findMany({ where: { feeStructureId: fs.id } });
      for (const inv of invs) {
        const isDemo = [demoChild1.id, demoChild2.id, otherChild.id].includes(inv.studentId);
        // Term 1 fully paid; Term 2: 75% paid, some partial; Term 3: ~30% paid early; demo children keep Term 3 open.
        const r = rnd();
        let amount = 0;
        if (ti === 0) amount = Number(inv.total);
        else if (ti === 1) amount = r < 0.75 ? Number(inv.total) : r < 0.85 ? Math.round(Number(inv.total) / 2) : 0;
        else amount = !isDemo && r < 0.3 ? Number(inv.total) : 0;
        if (isDemo && ti === 1) amount = Number(inv.total);
        if (amount <= 0) continue;
        const paidAt = DateTime.fromISO(t.due).minus({ days: Math.floor(rnd() * 20) }).set({ hour: 10 + Math.floor(rnd() * 6) }).toJSDate();
        const method = pick(["CASH", "UPI_OFFLINE", "CHEQUE", "BANK_TRANSFER"] as const);
        const p = await db.payment.create({
          data: { schoolId: sid, invoiceId: inv.id, amount, method, referenceNo: method === "CASH" ? null : `REF${100000 + ++rct}`, recordedById: adminUser.id },
        });
        await capturePayment(p.id, { verifiedVia: "OFFLINE_ENTRY", paidAt });
      }
    }
  }
  // Mark late fee on overdue Term 2 invoices
  const { applyLateFees } = await import("../src/server/services/fees");
  await applyLateFees(sid, d(today.toISODate()!));

  // ── Examinations ──
  console.log("Creating examinations and results…");
  const teacherCtx = async (teacherId: string): Promise<Ctx> => {
    const t = await db.teacher.findUniqueOrThrow({ where: { id: teacherId }, include: { staff: { include: { user: true } } } });
    return { ...ctx, user: { id: t.staff.userId!, name: t.staff.name, username: t.staff.user!.username, email: t.staff.email }, roles: ["TEACHER"], permissions: new Set(DEFAULT_ROLE_PERMISSIONS.TEACHER) } as Ctx;
  };
  for (const c of classes) {
    const codes = subjectsFor(c.level);
    const mk = async (name: string, type: "QUARTERLY" | "HALF_YEARLY", start: string, end: string) =>
      db.examination.create({
        data: {
          schoolId: sid, academicYearId: year.id, classId: c.id, name, type, startDate: d(start), endDate: d(end), status: "MARKS_ENTRY",
          subjects: { create: codes.map((code, i) => ({ subjectId: subjects[code], maxMarks: c.level <= 0 ? 50 : 100, passMarks: c.level <= 0 ? 17 : 33, examDate: d(DateTime.fromISO(start).plus({ days: i }).toISODate()!) })) },
        },
        include: { subjects: true },
      });
    const q = await mk("Quarterly Examination", "QUARTERLY", "2026-09-21", "2026-09-30");
    const h = await mk("Half-Yearly Examination", "HALF_YEARLY", "2026-12-14", "2026-12-23");
    void h;
    for (const s of c.sections) {
      const enr = await db.studentEnrollment.findMany({ where: { sectionId: s.id } });
      for (const es of q.subjects) {
        const asg = await db.teacherAssignment.findFirstOrThrow({ where: { sectionId: s.id, subjectId: es.subjectId } });
        const max = Number(es.maxMarks);
        await saveMarks(await teacherCtx(asg.teacherId), {
          examSubjectId: es.id, sectionId: s.id, submit: true,
          entries: enr.map((e) => {
            const absent = rnd() < 0.01;
            const ability = 0.45 + ((e.studentId.charCodeAt(e.studentId.length - 1) % 10) / 20);
            const m = Math.max(0, Math.min(max, Math.round(max * (ability + (rnd() - 0.5) * 0.3))));
            return { studentId: e.studentId, marksObtained: absent ? null : m, isAbsent: absent };
          }),
        });
      }
    }
    await approveExam(ctx, q.id);
    // Publish quarterly for every class; notifications are created for parents (sent once channels are configured).
    await publishExam(ctx, q.id);
  }
  await db.reportCard.updateMany({ where: { studentId: demoChild1.id }, data: { teacherRemarks: "Aarav is attentive and participates enthusiastically. Needs to improve handwriting.", principalRemarks: "Good progress. Keep it up!" } });

  // ── Announcements ──
  console.log("Creating announcements, homework, CMS…");
  await saveAnnouncement(ctx, {
    type: "HOLIDAY", title: "Christmas Holiday", body: "The school will remain closed on 25th December 2026 on account of Christmas. Classes resume on 26th December.",
    audience: "ALL", classIds: [], sectionIds: [], eventDate: d("2026-12-25"), showOnWebsite: true, notifyParents: true, attachmentIds: [], action: "publish",
  });
  await saveAnnouncement(ctx, {
    type: "EXAMINATION", title: "Half-Yearly Examination schedule", body: "Half-yearly examinations for Classes 1 to 10 will be held from 14th to 23rd December 2026. Detailed subject-wise timetable is available in the parent portal.",
    audience: "ALL", classIds: [], sectionIds: [], eventDate: d("2026-12-14"), eventEndDate: d("2026-12-23"), showOnWebsite: true, notifyParents: false, attachmentIds: [], action: "publish",
  });
  await saveAnnouncement(ctx, {
    type: "PARENT_MEETING", title: "Parent-Teacher Meeting — Class 5", body: "PTM for Class 5 (both sections) on Saturday, 12th December 2026 from 9:30 AM to 12:30 PM. Please bring the student diary.",
    audience: "TARGETED", classIds: [c5a.classId], sectionIds: [], eventDate: d("2026-12-12"), showOnWebsite: false, notifyParents: true, attachmentIds: [], action: "publish",
  });
  await saveAnnouncement(ctx, {
    type: "EVENT", title: "Annual Day 2026 — save the date", body: "Our Annual Day celebrations will be held on 16th January 2027 at the school auditorium. Rehearsal schedules will follow.",
    audience: "ALL", classIds: [], sectionIds: [], eventDate: d("2027-01-16"), showOnWebsite: true, notifyParents: true, attachmentIds: [],
    action: "schedule", publishAt: DateTime.now().plus({ days: 2 }).toJSDate(),
  });
  await saveAnnouncement(ctx, {
    type: "TRANSPORT", title: "Route 7 bus timing change", body: "From Monday, Route 7 (Kondapur) pickup will be 10 minutes earlier at each stop.",
    audience: "ALL", classIds: [], sectionIds: [], showOnWebsite: false, notifyParents: false, attachmentIds: [], action: "draft",
  });

  // Homework by the demo teacher for Class 5-A English
  const t0 = await teacherCtx(teachers[0].id);
  await createHomework(t0, { sectionId: c5a.id, subjectId: subjects.ENG, title: "Essay: My favourite festival", description: "Write a 200-word essay on your favourite festival. Mention how your family celebrates it.", dueDate: today.plus({ days: 3 }).toJSDate(), attachmentIds: [], allowSubmission: true });
  await createHomework(t0, { sectionId: c5a.id, subjectId: subjects.ENG, title: "Grammar worksheet — Tenses", description: "Complete exercises 1–4 on page 58 of the grammar workbook.", dueDate: today.plus({ days: 1 }).toJSDate(), attachmentIds: [], allowSubmission: false });
  const mathAsg = await db.teacherAssignment.findFirstOrThrow({ where: { sectionId: c5a.id, subjectId: subjects.MAT } });
  await createHomework(await teacherCtx(mathAsg.teacherId), { sectionId: c5a.id, subjectId: subjects.MAT, title: "Fractions practice", description: "Solve the 15 fraction problems from Chapter 6 exercise 6.3.", dueDate: today.plus({ days: 2 }).toJSDate(), attachmentIds: [], allowSubmission: true });

  // Leave applications
  const tStaff = await db.staff.findFirstOrThrow({ where: { teacher: { id: teachers[1].id } } });
  await db.leaveApplication.create({ data: { schoolId: sid, staffId: tStaff.id, leaveType: "CASUAL", fromDate: d(today.plus({ days: 4 }).toISODate()!), toDate: d(today.plus({ days: 5 }).toISODate()!), reason: "Family function out of town." } });

  // ── Admissions (applying for 2027-28) ──
  const nextClasses = await db.class.findMany({ where: { academicYearId: nextYear.id } });
  const docPdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
  const statuses = ["SUBMITTED", "SUBMITTED", "SUBMITTED", "UNDER_REVIEW", "UNDER_REVIEW", "DOCUMENTS_REQUESTED", "APPROVED", "APPROVED", "REJECTED"] as const;
  for (let i = 0; i < 24; i++) {
    const gender: Gender = rnd() < 0.5 ? "MALE" : "FEMALE";
    const first = pick(gender === "MALE" ? BOYS : GIRLS), last = pick(SURNAMES);
    const cls = pick(nextClasses.filter((c) => c.numericLevel <= 6));
    const status = statuses[i % statuses.length];
    const created = DateTime.now().minus({ days: Math.floor(rnd() * 150) });
    const photo = await saveUpload({ schoolId: sid, data: await svgPng(avatarSvg(first[0] + last[0], i * 25), "jpeg"), originalName: "photo.jpg" });
    const bc = await saveUpload({ schoolId: sid, data: docPdf, originalName: "birth-certificate.pdf" });
    const ap = await saveUpload({ schoolId: sid, data: docPdf, originalName: "address-proof.pdf" });
    const mobile = `91${String(10000000 + i * 7919).slice(0, 8)}`;
    await db.admission.create({
      data: {
        schoolId: sid, applicationNo: `ADM-2027-${String(i + 101).padStart(6, "0")}`, academicYearId: nextYear.id, applyingClassId: cls.id, status,
        dedupeHash: `seed-${i}`, studentFirstName: first, studentLastName: last, dob: d(`${2027 - cls.numericLevel - 5}-0${1 + (i % 9)}-1${i % 9}`), gender,
        nationality: "Indian", bloodGroup: "O+", previousSchool: cls.numericLevel > 0 ? "Little Flower School" : null, previousClass: cls.numericLevel > 0 ? `Class ${cls.numericLevel - 1}` : null,
        fatherName: `${pick(BOYS)} ${last}`, fatherOccupation: pick(OCCUPATIONS), motherName: `${pick(GIRLS)} ${last}`, motherOccupation: pick(OCCUPATIONS),
        primaryContactName: `${pick(BOYS)} ${last}`, mobile, whatsappNumber: mobile, email: `applicant${i}@mail.demo`, whatsappOptIn: true,
        addressLine: `${10 + i}, ${pick(["Jubilee Hills", "Madhapur", "Kondapur"])}`, city: "Hyderabad", state: "Telangana", pincode: "500033",
        reviewNote: status === "DOCUMENTS_REQUESTED" ? "Please upload the transfer certificate from the previous school." : status === "REJECTED" ? "Seats for the requested class are full." : null,
        createdAt: created.toJSDate(),
        documents: { create: [{ type: "PHOTO", fileId: photo.id }, { type: "BIRTH_CERTIFICATE", fileId: bc.id }, { type: "ADDRESS_PROOF", fileId: ap.id }] },
        history: { create: [{ toStatus: "SUBMITTED", note: "Application submitted online", createdAt: created.toJSDate() }, ...(status !== "SUBMITTED" ? [{ fromStatus: "SUBMITTED" as const, toStatus: status, note: "Reviewed", createdAt: created.plus({ days: 3 }).toJSDate() }] : [])] },
      },
    });
  }
  await db.counter.create({ data: { schoolId: sid, key: "ADM-2027", value: 124 } });

  for (const [n, msg, type] of [
    ["Rekha Patel", "Is there a school bus facility from Miyapur?", "GENERAL"], ["Sanjay Kumar", "Seeking admission for Class 3 for my son for 2027-28.", "ADMISSION"],
    ["Farah Khan", "What is the fee structure for LKG?", "ADMISSION"],
  ] as const) {
    await db.enquiry.create({ data: { schoolId: sid, type, name: n, phone: `9${String(Math.floor(rnd() * 1e9)).padStart(9, "0")}`, message: msg, classInterested: type === "ADMISSION" ? "Class 3" : null } });
  }

  // ── Website CMS ──
  const img = async (title: string, hue: number, motif: string) => (await saveUpload({ schoolId: sid, data: await svgPng(sceneSvg(title, hue, motif), "jpeg"), originalName: `${title}.jpg`, isPublic: true })).id;
  const heroImg = await img("Green Valley Public School", 220, "🏫");
  const blocks: [string, Prisma.SiteBlockCreateInput | Record<string, unknown>][] = [
    ["hero", { title: "Where curious minds grow into confident leaders", subtitle: "CBSE-affiliated school in Banjara Hills offering LKG to Class 10 with a focus on inquiry, values and all-round development.", imageFileId: heroImg }],
    ["welcome", { title: "Welcome to Green Valley", body: "For over 25 years, Green Valley Public School has provided a safe, joyful and rigorous learning environment. Our 1,200 students learn from experienced teachers in smart classrooms, well-equipped laboratories and green open spaces.\n\nWe believe every child is unique and deserves an education that builds knowledge, character and compassion." }],
    ["principal", { title: "Principal's message", subtitle: "Dr. Lakshmi Narayanan, Principal", body: "Education is not the filling of a pail but the lighting of a fire. At Green Valley, we partner with parents to help each child discover their strengths. I invite you to visit our campus and experience our vibrant learning community." }],
    ["vision", { title: "Our vision", body: "To nurture responsible global citizens who think critically, act ethically and lead with empathy." }],
    ["mission", { title: "Our mission", body: "To provide holistic, student-centred education through innovative teaching, strong values and a partnership with families and the community." }],
    ["about", { title: "About Green Valley Public School", body: "Founded in 1998 by the Green Valley Educational Society, the school is affiliated to CBSE (Affiliation No. 130000) and spans a 5-acre campus in the heart of Hyderabad.\n\nOur pedagogy blends the CBSE curriculum with experiential learning, sports, arts and community service. We are proud of consistent 100% board results and our alumni studying at leading institutions." }],
    ["academics", { title: "Academic programmes", body: "Our curriculum follows CBSE guidelines with activity-based learning in the early years and concept mastery in middle and secondary school.", items: [
      { title: "Pre-Primary (LKG – UKG)", text: "Play-way, Montessori-inspired learning building language, numeracy and social skills.", icon: "Baby" },
      { title: "Primary (Classes 1 – 5)", text: "Strong foundations in languages, mathematics and EVS with project-based learning.", icon: "BookOpen" },
      { title: "Middle School (Classes 6 – 8)", text: "Subject specialists, science labs, coding and olympiad preparation.", icon: "FlaskConical" },
      { title: "Secondary (Classes 9 – 10)", text: "Board preparation with mentoring, mock tests and career guidance.", icon: "GraduationCap" },
    ] }],
    ["facilities", { title: "Facilities", items: [
      { title: "Science & Computer Labs", text: "Separate physics, chemistry, biology labs and a 40-seat computer lab.", icon: "FlaskConical" },
      { title: "Library", text: "12,000+ books, periodicals and a digital reading corner.", icon: "Library" },
      { title: "Sports", text: "Cricket ground, basketball and badminton courts, yoga hall and coaching.", icon: "Trophy" },
      { title: "Transportation", text: "GPS-tracked buses on 14 routes with trained attendants.", icon: "Bus" },
      { title: "Smart Classrooms", text: "Interactive panels in every classroom.", icon: "Monitor" },
      { title: "Health & Safety", text: "Full-time nurse, CCTV coverage and fire-safety certified campus.", icon: "ShieldCheck" },
    ] }],
    ["achievements", { title: "Achievements", items: [
      { title: "100% CBSE results", text: "Ten consecutive years of 100% pass in Class 10 boards.", icon: "Award" },
      { title: "State science fair winners", text: "First prize at the Telangana State Science Exhibition 2025.", icon: "Medal" },
      { title: "Green School award", text: "Recognised for rainwater harvesting and solar initiatives.", icon: "Leaf" },
    ] }],
    ["admissions", { title: "Admissions 2027-28 are open", body: "Applications are invited for LKG to Class 9. Apply online, upload documents and track your application status anytime. Our admissions team will contact you for an interaction.\n\nAge criteria: LKG — 3.5 years as on 31st March 2027." }],
    ["infrastructure", { title: "Infrastructure", body: "Our 5-acre campus houses 48 classrooms, three science laboratories, a computer lab, a library, an auditorium with 600 seats, an indoor sports hall, a cafeteria serving nutritious meals, and wide play areas." }],
    ["contact", { title: "Contact us", body: "Office hours: Monday – Saturday, 8:00 AM to 4:00 PM" }],
  ];
  for (const [key, data] of blocks) await db.siteBlock.create({ data: { schoolId: sid, key, ...(data as object) } });
  const albums: [string, number, string, string][] = [
    ["Annual Day 2025", 280, "🎭", "Events"], ["Science Exhibition", 160, "🔬", "Academics"], ["Sports Meet", 20, "🏆", "Sports"], ["Library", 200, "📚", "Campus"],
    ["Computer Lab", 240, "💻", "Campus"], ["Independence Day", 30, "🇮🇳", "Events"], ["Art & Craft", 320, "🎨", "Activities"], ["Field Trip", 120, "🚌", "Activities"],
  ];
  for (const [i, [title, hue, motif, album]] of albums.entries()) await db.galleryImage.create({ data: { schoolId: sid, fileId: await img(title, hue, motif), caption: title, album, sortOrder: i } });
  await db.event.create({ data: { schoolId: sid, title: "Annual Day 2026", description: "Cultural performances by students of all classes, prize distribution and the principal's address.", startsAt: d("2027-01-16"), location: "School Auditorium" } });
  await db.event.create({ data: { schoolId: sid, title: "Inter-school Science Quiz", description: "Teams from 20 schools compete in our flagship science quiz.", startsAt: d("2026-12-19"), location: "Seminar Hall" } });
  await db.event.create({ data: { schoolId: sid, title: "Sports Day", description: "Track and field events, march past and house competitions.", startsAt: d("2026-11-20"), location: "School Ground" } });
  for (const [author, role, quote] of [
    ["Kavya Rao", "Parent of a Class 4 student", "The teachers genuinely care. My daughter looks forward to school every day, and the parent portal keeps us informed about everything."],
    ["Arun Mehta", "Parent of Class 8 & Class 2 students", "Excellent balance of academics and activities. Fee payment and attendance alerts on WhatsApp are so convenient."],
    ["Sneha Iyer", "Alumna, Batch of 2019", "Green Valley gave me the confidence to dream big. The science lab sessions sparked my interest in research."],
  ] as const) await db.testimonial.create({ data: { schoolId: sid, author, role, quote } });

  const counts = { students: await db.student.count(), parents: await db.parent.count(), staff: await db.staff.count(), invoices: await db.studentInvoice.count(), payments: await db.payment.count(), attendance: await db.attendance.count(), reportCards: await db.reportCard.count(), notifications: await db.notification.count() };
  console.log("Seed complete:", counts);
  console.log(`\nDemo accounts (password for all: ${process.env.DEMO_PASSWORD ? "the DEMO_PASSWORD you set" : DEMO_PASSWORD})\n  superadmin · admin · principal · reception · accounts · teacher · parent · parent2 · student`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
