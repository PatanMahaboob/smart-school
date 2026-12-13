// System default templates (schoolId = null). Schools can override per event/channel.
// WhatsApp bodies mirror the approved template; `providerTemplate` must match the template name
// approved in Meta Business Manager, and `variables` order maps to {{1}}, {{2}}, …
export const DEFAULT_TEMPLATES: {
  eventType: string;
  title: string;
  body: string;
  variables: string[];
  providerTemplate: string;
}[] = [
  {
    eventType: "ADMISSION_SUBMITTED",
    title: "Application received",
    body: "Dear {{parentName}}, the admission application for {{studentName}} has been received by {{schoolName}}. Application No: {{applicationNo}}. Track it at {{trackUrl}}",
    variables: ["parentName", "studentName", "schoolName", "applicationNo", "trackUrl"],
    providerTemplate: "admission_submitted",
  },
  {
    eventType: "ADMISSION_STATUS",
    title: "Admission application update",
    body: "Dear {{parentName}}, application {{applicationNo}} for {{studentName}} is now: {{status}}. {{note}}",
    variables: ["parentName", "applicationNo", "studentName", "status", "note"],
    providerTemplate: "admission_status_update",
  },
  {
    eventType: "ADMISSION_NEW_FOR_ADMIN",
    title: "New admission application",
    body: "New application {{applicationNo}} for {{studentName}} ({{className}}) has been submitted.",
    variables: ["applicationNo", "studentName", "className"],
    providerTemplate: "admin_new_admission",
  },
  {
    eventType: "ACCOUNT_ACTIVATION",
    title: "Activate your parent portal account",
    body: "Dear {{name}}, {{studentName}} is now enrolled at {{schoolName}} (Admission No {{admissionNo}}). Set your portal password here (valid 7 days): {{link}}",
    variables: ["name", "studentName", "schoolName", "admissionNo", "link"],
    providerTemplate: "portal_activation",
  },
  {
    eventType: "FEE_INVOICE",
    title: "Fee invoice issued",
    body: "Dear {{parentName}}, invoice {{invoiceNo}} of {{amount}} for {{studentName}} ({{title}}) is due on {{dueDate}}. Pay securely: {{payUrl}}",
    variables: ["parentName", "invoiceNo", "amount", "studentName", "title", "dueDate", "payUrl"],
    providerTemplate: "fee_invoice",
  },
  {
    eventType: "FEE_REMINDER",
    title: "Fee payment reminder",
    body: "Dear {{parentName}}, a balance of {{balance}} for {{studentName}} (invoice {{invoiceNo}}) is {{when}}. Pay securely: {{payUrl}}",
    variables: ["parentName", "balance", "studentName", "invoiceNo", "when", "payUrl"],
    providerTemplate: "fee_reminder",
  },
  {
    eventType: "PAYMENT_SUCCESS",
    title: "Payment received",
    body: "Dear {{parentName}}, we received {{amount}} for {{studentName}} (invoice {{invoiceNo}}). Receipt {{receiptNo}}. Balance: {{balance}}. Download: {{receiptUrl}}",
    variables: ["parentName", "amount", "studentName", "invoiceNo", "receiptNo", "balance", "receiptUrl"],
    providerTemplate: "payment_received",
  },
  {
    eventType: "STUDENT_ABSENT",
    title: "Absence alert",
    body: "Dear {{parentName}}, {{studentName}} ({{className}}) was marked absent today, {{date}}. Please contact the school if this is unexpected.",
    variables: ["parentName", "studentName", "className", "date"],
    providerTemplate: "student_absent",
  },
  {
    eventType: "RESULT_PUBLISHED",
    title: "Results published",
    body: "Dear {{parentName}}, results of {{examName}} for {{studentName}} are published: {{percentage}}% ({{grade}}, {{result}}). View the report card: {{url}}",
    variables: ["parentName", "examName", "studentName", "percentage", "grade", "result", "url"],
    providerTemplate: "result_published",
  },
  {
    eventType: "ANNOUNCEMENT",
    title: "{{title}}",
    body: "{{schoolName}}: {{title}} — {{summary}}",
    variables: ["schoolName", "title", "summary"],
    providerTemplate: "school_announcement",
  },
  {
    eventType: "HOLIDAY",
    title: "Holiday notice: {{title}}",
    body: "{{schoolName}}: {{title}} on {{dates}}. {{summary}}",
    variables: ["schoolName", "title", "dates", "summary"],
    providerTemplate: "holiday_notice",
  },
  {
    eventType: "HOMEWORK_ASSIGNED",
    title: "New homework: {{subject}}",
    body: "{{studentName}} has new {{subject}} homework: {{title}}, due {{dueDate}}.",
    variables: ["studentName", "subject", "title", "dueDate"],
    providerTemplate: "homework_assigned",
  },
];

export function render(tpl: string, vars: Record<string, unknown>) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? "" : String(vars[k])));
}
