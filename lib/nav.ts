import type { Perm } from "./perm";
export interface NavItem { href: string; label: string; any?: Perm[] }
export const STAFF_NAV: NavItem[] = [
  { href: "/app", label: "Home" }, { href: "/app/setup", label: "Setup", any: ["workspace.manage"] }, { href: "/app/admissions", label: "Admissions", any: ["admissions.read"] }, { href: "/app/students", label: "Students", any: ["students.read"] },
  { href: "/app/academics", label: "Academics", any: ["academics.read"] }, { href: "/app/teaching", label: "Teaching", any: ["registration.manage", "timetable.manage", "attendance.mark", "marks.enter", "registration.advise", "academics.read"] },
  { href: "/app/exams", label: "Exams & results", any: ["exams.manage", "marks.enter", "results.moderate", "results.approve", "results.publish", "transcripts.issue", "results.revalue"] },
  { href: "/app/fees", label: "Fees", any: ["fees.read", "fees.plan", "scholarships.decide"] }, { href: "/app/people", label: "People & roles", any: ["users.manage", "roles.manage", "audit.read"] }, { href: "/app/billing", label: "Billing", any: ["billing.manage"] },
];
export const PORTAL_NAV: NavItem[] = [{ href: "/app/portal", label: "Home" }, { href: "/app/portal/timetable", label: "Timetable" }, { href: "/app/portal/register", label: "Registration" }, { href: "/app/portal/attendance", label: "Attendance" }, { href: "/app/portal/results", label: "Results" }, { href: "/app/portal/dues", label: "Fees & dues" }, { href: "/app/portal/requests", label: "Requests" }];
