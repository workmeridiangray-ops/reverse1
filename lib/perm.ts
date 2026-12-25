/** Permission catalogue and default role templates. Enforced server-side (requirePerm/tenantAction) and, for tenancy, by Postgres RLS. */
export const PERMISSIONS = {
  "workspace.manage": "Edit institution details and setup", "billing.manage": "Manage subscription and invoices", "users.manage": "Invite, suspend and remove users", "roles.manage": "Edit roles and sensitive permissions",
  "audit.read": "Read the audit trail", "support.approve": "Approve platform support access", "academics.read": "View structure, courses and regulations", "academics.write": "Edit campuses, departments, programmes, courses, terms",
  "regulations.write": "Create and activate regulation versions", "admissions.read": "View enquiries, applications, seat matrix", "admissions.write": "Manage applications and merit review", "admissions.decide": "Issue offers and enrol",
  "students.read": "View student records", "students.write": "Create and edit student records", "students.sensitive": "View accommodation records", "requests.manage": "Decide student-service requests",
  "registration.manage": "Manage sections, overrides, waitlists", "registration.advise": "Approve registrations for advisees", "timetable.manage": "Build timetables and book rooms", "attendance.mark": "Mark attendance for own sections",
  "attendance.correct": "Correct attendance", "marks.enter": "Enter marks for own sections", "results.moderate": "Moderate marks", "results.approve": "Approve results", "results.publish": "Publish results", "results.revalue": "Decide revaluations",
  "transcripts.issue": "Issue transcripts", "exams.manage": "Plan exams and issue hall tickets", "exams.exceptions": "Grant exam eligibility exceptions", "fees.read": "View fee accounts", "fees.collect": "Record receipts and reconcile",
  "fees.plan": "Edit fee plans and raise demands", "fees.adjust": "Post concessions and adjustments", "fees.refund.request": "Request refunds", "fees.refund.approve": "Approve refunds", "scholarships.decide": "Decide scholarships",
  "campus.manage": "Manage library and hostel registers", "reports.read": "View reports", "reports.export": "Download reports", "data.import": "Import data", "data.export": "Export data", "integrations.manage": "Manage API keys and webhooks",
  "assignments.manage": "Create assignments and grade submissions for own sections", "progression.decide": "Decide term progression and graduation", "placements.manage": "Manage placement companies and opportunities",
  "portal.student": "Student portal", "portal.guardian": "Guardian portal",
} as const;
export type Perm = keyof typeof PERMISSIONS;
export const ALL_PERMS = Object.keys(PERMISSIONS) as Perm[];
export const SENSITIVE_PERMS: Perm[] = ["students.sensitive", "fees.adjust", "fees.refund.approve", "results.publish", "results.approve", "exams.exceptions", "roles.manage", "users.manage", "data.export", "billing.manage"];
export interface RoleTemplate { key: string; name: string; description: string; permissions: Perm[] }
const p = (...x: Perm[]) => x;
export const ROLE_TEMPLATES: RoleTemplate[] = [
  { key: "owner", name: "Institution owner", description: "Full control of workspace, billing and users.", permissions: ALL_PERMS.filter((x) => !x.startsWith("portal.")) },
  { key: "registrar", name: "Registrar", description: "Student records, registration, timetable, requests.", permissions: p("academics.read", "academics.write", "regulations.write", "students.read", "students.write", "requests.manage", "registration.manage", "timetable.manage", "attendance.correct", "transcripts.issue", "reports.read", "reports.export", "data.import", "audit.read", "admissions.read", "progression.decide") },
  { key: "admissions", name: "Admissions officer", description: "Applications, merit, offers, enrolment.", permissions: p("academics.read", "admissions.read", "admissions.write", "admissions.decide", "students.read", "students.write", "reports.read") },
  { key: "dept_head", name: "Head of department", description: "Department overview and advising.", permissions: p("academics.read", "students.read", "registration.advise", "reports.read", "attendance.correct") },
  { key: "faculty", name: "Faculty", description: "Teaches assigned sections.", permissions: p("academics.read", "students.read", "attendance.mark", "marks.enter", "registration.advise", "assignments.manage") },
  { key: "exam_controller", name: "Examination controller", description: "Exams, moderation, approval, publication.", permissions: p("academics.read", "students.read", "exams.manage", "exams.exceptions", "results.moderate", "results.approve", "results.publish", "results.revalue", "transcripts.issue", "reports.read", "progression.decide") },
  { key: "finance", name: "Finance officer", description: "Fee plans, receipts, scholarships, refunds.", permissions: p("academics.read", "students.read", "fees.read", "fees.collect", "fees.plan", "fees.adjust", "fees.refund.request", "fees.refund.approve", "scholarships.decide", "reports.read", "reports.export") },
  { key: "campus_ops", name: "Campus operations", description: "Library and hostel.", permissions: p("students.read", "campus.manage", "placements.manage", "reports.read") },
  { key: "student", name: "Student", description: "Own timetable, registration, dues, results.", permissions: p("portal.student") },
  { key: "guardian", name: "Guardian", description: "Read-only access to an authorised ward.", permissions: p("portal.guardian") },
];
